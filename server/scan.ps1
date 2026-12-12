$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$cs = Get-CimInstance Win32_ComputerSystem
$os = Get-CimInstance Win32_OperatingSystem

$registry = @()
$root = 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}'
Get-ChildItem $root -ErrorAction SilentlyContinue | ForEach-Object {
  $p = Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue
  if ($p.DriverDesc) {
    $bytes = 0L
    $raw = $p.'HardwareInformation.qwMemorySize'
    if ($raw) { $bytes = [int64]$raw }
    $registry += [PSCustomObject]@{
      Name = [string]$p.DriverDesc
      VramBytes = $bytes
    }
  }
}

$controllers = @()
Get-CimInstance Win32_VideoController | ForEach-Object {
  if ($_.Name -and $_.Name -notmatch 'Microsoft Basic Display') {
    $adapter = 0L
    if ($_.AdapterRAM) { $adapter = [int64]$_.AdapterRAM }
    $controllers += [PSCustomObject]@{
      Name = [string]$_.Name
      AdapterBytes = $adapter
      Driver = [string]$_.DriverVersion
    }
  }
}

$nvidia = @()
$smi = Get-Command nvidia-smi -ErrorAction SilentlyContinue
if ($smi) {
  $lines = & nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits 2>$null
  foreach ($line in @($lines)) {
    if (-not $line) { continue }
    $parts = $line -split ','
    if ($parts.Count -ge 2) {
      $mb = 0
      [void][int]::TryParse($parts[1].Trim(), [ref]$mb)
      $nvidia += [PSCustomObject]@{
        Name = $parts[0].Trim()
        VramMb = $mb
      }
    }
  }
}

$drives = @()
Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object {
  $drives += [PSCustomObject]@{
    Id = [string]$_.DeviceID
    SizeBytes = [int64]$_.Size
    FreeBytes = [int64]$_.FreeSpace
  }
}

$cpuName = ''
$cores = 0
$threads = 0
$mhz = 0
if ($cpu) {
  $cpuName = [string]$cpu.Name
  $cores = [int]$cpu.NumberOfCores
  $threads = [int]$cpu.NumberOfLogicalProcessors
  $mhz = [int]$cpu.MaxClockSpeed
}

$ramBytes = 0L
$model = ''
if ($cs) {
  $ramBytes = [int64]$cs.TotalPhysicalMemory
  $model = (([string]$cs.Manufacturer) + ' ' + ([string]$cs.Model)).Trim()
}

$osName = ''
$osVersion = ''
$osArch = ''
if ($os) {
  $osName = [string]$os.Caption
  $osVersion = [string]$os.Version
  $osArch = [string]$os.OSArchitecture
}

$result = [PSCustomObject]@{
  Cpu = [PSCustomObject]@{
    Name = $cpuName
    Cores = $cores
    Threads = $threads
    Mhz = $mhz
  }
  RamBytes = $ramBytes
  Model = $model
  Os = [PSCustomObject]@{
    Name = $osName
    Version = $osVersion
    Arch = $osArch
  }
  Gpus = @($controllers)
  RegistryGpus = @($registry)
  Nvidia = @($nvidia)
  Drives = @($drives)
}

$result | ConvertTo-Json -Depth 6 -Compress
