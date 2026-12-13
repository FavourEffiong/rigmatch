using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class RigMatchSetup
{
    private const string Version = "@@VERSION@@";

    [STAThread]
    private static int Main(string[] args)
    {
        bool quiet = Has(args, "/quiet");
        bool remove = Has(args, "/uninstall");
        string install = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Programs",
            "RigMatch");
        try
        {
            if (remove)
            {
                Uninstall(install);
                if (!quiet)
                {
                    MessageBox.Show(
                        "RigMatch has been removed from this user account.",
                        "RigMatch",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information);
                }
                return 0;
            }
            bool updating = Directory.Exists(install);
            Install(install);
            if (!quiet)
            {
                MessageBox.Show(
                    updating
                        ? "RigMatch " + Version + " replaced the copy already installed for this user. Uninstall it from Settings, Apps."
                        : "RigMatch " + Version + " is installed for this user. Open it from the Start menu. Uninstall it from Settings, Apps.",
                    "RigMatch",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Information);
                Process.Start(new ProcessStartInfo
                {
                    FileName = Path.Combine(Environment.SystemDirectory, "wscript.exe"),
                    Arguments = Quote(Path.Combine(install, "RigMatch.vbs")),
                    WorkingDirectory = install,
                    UseShellExecute = false
                });
            }
            return 0;
        }
        catch (Exception ex)
        {
            if (!quiet)
            {
                MessageBox.Show(ex.Message, "RigMatch", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            return 1;
        }
    }

    private static bool Has(string[] args, string flag)
    {
        if (args == null) return false;
        foreach (string arg in args)
        {
            if (string.Equals(arg, flag, StringComparison.OrdinalIgnoreCase)) return true;
        }
        return false;
    }

    private static void Install(string install)
    {
        string temp = Path.Combine(Path.GetTempPath(), "RigMatch-setup-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(temp);
        try
        {
            string zipPath = Path.Combine(temp, "payload.zip");
            using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("RigMatchPayload"))
            {
                if (resource == null) throw new InvalidOperationException("The installer is missing its files.");
                using (FileStream file = File.Create(zipPath))
                {
                    resource.CopyTo(file);
                }
            }
            string extracted = Path.Combine(temp, "out");
            ZipFile.ExtractToDirectory(zipPath, extracted);
            string source = Path.Combine(extracted, "RigMatch");
            if (!Directory.Exists(source)) throw new InvalidOperationException("The installer payload is not a RigMatch folder.");
            try
            {
                CopyAll(source, install);
            }
            catch (IOException)
            {
                throw new InvalidOperationException("Close RigMatch, then run the installer again.");
            }
            string uninstallScript = Path.Combine(install, "uninstall.vbs");
            File.WriteAllText(uninstallScript, UninstallScript(install));
            CreateShortcut(install);
            Register(install, uninstallScript);
        }
        finally
        {
            try { Directory.Delete(temp, true); } catch { }
        }
    }

    private static void CopyAll(string from, string to)
    {
        Directory.CreateDirectory(to);
        foreach (string file in Directory.GetFiles(from))
        {
            File.Copy(file, Path.Combine(to, Path.GetFileName(file)), true);
        }
        foreach (string dir in Directory.GetDirectories(from))
        {
            CopyAll(dir, Path.Combine(to, Path.GetFileName(dir)));
        }
    }

    private static void CreateShortcut(string install)
    {
        string shortcut = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.Programs),
            "RigMatch.lnk");
        Type shellType = Type.GetTypeFromProgID("WScript.Shell");
        object shell = Activator.CreateInstance(shellType);
        object link = shellType.InvokeMember("CreateShortcut", System.Reflection.BindingFlags.InvokeMethod, null, shell, new object[] { shortcut });
        Type linkType = link.GetType();
        linkType.InvokeMember("TargetPath", System.Reflection.BindingFlags.SetProperty, null, link, new object[] { Path.Combine(Environment.SystemDirectory, "wscript.exe") });
        linkType.InvokeMember("Arguments", System.Reflection.BindingFlags.SetProperty, null, link, new object[] { "//B " + Quote(Path.Combine(install, "RigMatch.vbs")) });
        linkType.InvokeMember("WorkingDirectory", System.Reflection.BindingFlags.SetProperty, null, link, new object[] { install });
        linkType.InvokeMember("Description", System.Reflection.BindingFlags.SetProperty, null, link, new object[] { "RigMatch" });
        linkType.InvokeMember("Save", System.Reflection.BindingFlags.InvokeMethod, null, link, null);
    }

    private static void Register(string install, string uninstallScript)
    {
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\RigMatch"))
        {
            key.SetValue("DisplayName", "RigMatch");
            key.SetValue("DisplayVersion", Version);
            key.SetValue("Publisher", "RigMatch");
            key.SetValue("InstallLocation", install);
            key.SetValue("UninstallString", "wscript.exe //B " + Quote(uninstallScript));
            key.SetValue("NoModify", 1, RegistryValueKind.DWord);
            key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            key.SetValue("EstimatedSize", DirectorySizeKb(install), RegistryValueKind.DWord);
        }
    }

    private static int DirectorySizeKb(string dir)
    {
        long bytes = 0;
        foreach (string file in Directory.GetFiles(dir, "*", SearchOption.AllDirectories))
        {
            bytes += new FileInfo(file).Length;
        }
        long kb = bytes / 1024;
        if (kb > int.MaxValue) return int.MaxValue;
        return (int)kb;
    }

    private static string UninstallScript(string install)
    {
        string shortcut = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.Programs),
            "RigMatch.lnk");
        return string.Join("\r\n", new string[]
        {
            "Set fso = CreateObject(\"Scripting.FileSystemObject\")",
            "Set sh = CreateObject(\"Wscript.Shell\")",
            "On Error Resume Next",
            "sh.RegDelete \"HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\RigMatch\\\"",
            "If fso.FileExists(\"" + EscapeVbs(shortcut) + "\") Then fso.DeleteFile \"" + EscapeVbs(shortcut) + "\", True",
            "sh.Run \"cmd /c timeout /t 2 /nobreak >nul & rmdir /s /q \"\"" + EscapeCmd(install) + "\"\"\", 0, False",
            ""
        });
    }

    private static void Uninstall(string install)
    {
        string script = Path.Combine(install, "uninstall.vbs");
        if (File.Exists(script))
        {
            Process.Start(new ProcessStartInfo
            {
                FileName = Path.Combine(Environment.SystemDirectory, "wscript.exe"),
                Arguments = "//B " + Quote(script),
                UseShellExecute = false
            });
            return;
        }
        try
        {
            Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\RigMatch", false);
        }
        catch { }
        string shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "RigMatch.lnk");
        if (File.Exists(shortcut)) File.Delete(shortcut);
        if (Directory.Exists(install)) Directory.Delete(install, true);
    }

    private static string Quote(string value)
    {
        return "\"" + value + "\"";
    }

    private static string EscapeVbs(string value)
    {
        return value.Replace("\"", "\"\"");
    }

    private static string EscapeCmd(string value)
    {
        return value.Replace("\"", "");
    }
}
