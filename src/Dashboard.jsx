import { useState } from 'react';

const CONFIDENCE = {
  known: 'Known',
  estimated: 'Estimated',
  missing: 'Not read',
};

function formatWhen(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function SpecCard({ id, label, value, detail, confidence, open, onToggle, children }) {
  return (
    <article className={`spec ${open ? 'open' : ''}`}>
      <p className="spec-label">{label}</p>
      <h3>{value}</h3>
      {detail ? <p className="spec-detail">{detail}</p> : null}
      <div className="spec-foot">
        <span className={`pill conf-${confidence || 'missing'}`}>{CONFIDENCE[confidence] || 'Not read'}</span>
        <button type="button" className="more" aria-expanded={open} onClick={() => onToggle(id)}>
          {open ? 'Hide' : 'View more'}
        </button>
      </div>
      {open ? <div className="spec-more">{children}</div> : null}
    </article>
  );
}

function sourceClass(profile, scanning) {
  if (scanning) return profile?.source || 'wait';
  if (profile?.completeness === 'partial') return 'partial';
  return profile?.source || 'wait';
}

function sourceLabel(profile, scanning) {
  if (scanning) return 'Scanning';
  if (!profile) return 'Waiting';
  if (profile.completeness === 'partial') return 'Partial read';
  if (profile.source === 'local') return 'Local read';
  if (profile.source === 'manual') return 'Entered by you';
  return 'Browser estimate';
}

export default function Dashboard({ profile, scanning, scanError }) {
  const [openId, setOpenId] = useState('');
  const toggle = (id) => setOpenId((current) => (current === id ? '' : id));
  const cpu = profile?.cpu;
  const gpu = profile?.gpu;
  const modules = profile?.memoryModules || [];
  const drives = profile?.drives || [];
  const disks = profile?.disks || [];

  return (
    <section className="dashboard" aria-label="This PC">
      <div className="dash-head">
        <div>
          <h2>This PC</h2>
          <p className="model">
            {[
              profile?.pc?.name,
              profile?.model || (scanning ? 'Looking at this computer…' : 'Scan this PC to fill the profile'),
              profile?.chassis === 'laptop' ? 'Laptop' : profile?.chassis === 'desktop' ? 'Desktop' : '',
            ].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="dash-meta">
          <span className={`pill source-${sourceClass(profile, scanning)}`}>{sourceLabel(profile, scanning)}</span>
          {profile?.scannedAt ? <p className="when">Read at {formatWhen(profile.scannedAt)}</p> : null}
        </div>
      </div>

      {profile ? (
        <div className="specs">
          <SpecCard
            id="cpu"
            label="Processor"
            value={cpu?.name || 'Not reported'}
            detail={cpu?.cores ? `${cpu.cores} cores · ${cpu.threads || cpu.cores} threads` : ''}
            confidence={cpu?.confidence}
            open={openId === 'cpu'}
            onToggle={toggle}
          >
            <p>{cpu?.mhz ? `${(cpu.mhz / 1000).toFixed(2)} GHz base clock` : 'Base clock was not reported.'}</p>
            <p>{cpu?.confidence === 'known' ? `Class score ${cpu.score}` : 'Class score is estimated or unavailable.'}</p>
          </SpecCard>

          <SpecCard
            id="gpu"
            label="Graphics"
            value={gpu?.name || 'Not reported'}
            detail={
              gpu?.vramGb
                ? `${gpu.vramGb} GB dedicated`
                : gpu?.kind === 'integrated'
                  ? 'Shared memory'
                  : 'Memory not reported'
            }
            confidence={gpu?.confidence}
            open={openId === 'gpu'}
            onToggle={toggle}
          >
            <p>{gpu?.kind === 'discrete' ? 'Discrete adapter' : gpu?.kind === 'integrated' ? 'Integrated adapter' : 'Adapter type unknown'}</p>
            <p>{gpu?.driver ? `Driver ${gpu.driver}` : 'Driver version was not reported.'}</p>
            {(profile.gpus || []).length > 1 && (
              <ul>
                {profile.gpus.map((item) => (
                  <li key={`${item.name}-${item.driver}`}>{item.name}</li>
                ))}
              </ul>
            )}
          </SpecCard>

          <SpecCard
            id="ram"
            label="Memory"
            value={profile.ramGb ? `${profile.ramGb} GB` : 'Not reported'}
            detail={modules[0] ? [modules[0].type, modules[0].speedMhz ? `${modules[0].speedMhz} MHz` : ''].filter(Boolean).join(' · ') : ''}
            confidence={profile.ramGb ? 'known' : 'missing'}
            open={openId === 'ram'}
            onToggle={toggle}
          >
            {modules.length > 0 ? (
              <ul>
                {modules.map((mod, index) => (
                  <li key={`${mod.sizeGb}-${mod.speedMhz}-${index}`}>
                    {mod.sizeGb} GB{mod.type ? ` ${mod.type}` : ''}{mod.speedMhz ? ` · ${mod.speedMhz} MHz` : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p>Module details were not reported.</p>
            )}
          </SpecCard>

          <SpecCard
            id="storage"
            label="Storage"
            value={profile.freeGb ? `${profile.freeGb} GB free` : 'Not reported'}
            detail={disks.find((disk) => disk.mediaType)?.mediaType || 'Largest free block'}
            confidence={profile.freeGb ? 'known' : 'missing'}
            open={openId === 'storage'}
            onToggle={toggle}
          >
            {drives.length > 0 ? (
              <ul>
                {drives.map((drive) => (
                  <li key={drive.id}>{drive.id} {drive.freeGb} GB free of {drive.sizeGb} GB</li>
                ))}
              </ul>
            ) : (
              <p>Drive free space was not reported.</p>
            )}
            {disks.length > 0 && (
              <ul>
                {disks.map((disk) => (
                  <li key={`${disk.model}-${disk.sizeGb}`}>{[disk.mediaType, disk.model].filter(Boolean).join(' · ')}</li>
                ))}
              </ul>
            )}
          </SpecCard>

          <SpecCard
            id="os"
            label="System"
            value={profile.os?.name || 'Not reported'}
            detail={[profile.os?.arch, profile.chassis === 'laptop' ? 'Laptop' : profile.chassis === 'desktop' ? 'Desktop' : ''].filter(Boolean).join(' · ')}
            confidence={profile.source === 'browser' ? 'estimated' : profile.os?.name ? 'known' : 'missing'}
            open={openId === 'os'}
            onToggle={toggle}
          >
            <p>{profile.os?.version ? `Version ${profile.os.version}` : 'Build version was not reported.'}</p>
            {profile.pc?.name ? <p>Computer name {profile.pc.name}</p> : null}
            {profile.pc?.family ? <p>Family {profile.pc.family}</p> : null}
            {profile.pc?.product ? <p>Model {profile.pc.product}</p> : null}
            {profile.pc?.bios ? <p>BIOS {profile.pc.bios}</p> : null}
            <p>{profile.source === 'local' ? 'Read from this computer.' : 'Inferred from the browser. Windows 11 still looks like Windows 10 here.'}</p>
          </SpecCard>
        </div>
      ) : (
        <p className="waiting">Looking at this computer…</p>
      )}

      {profile?.notes?.length > 0 && (
        <ul className="notes">
          {profile.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
      {scanError ? <p className="banner">{scanError}</p> : null}
    </section>
  );
}
