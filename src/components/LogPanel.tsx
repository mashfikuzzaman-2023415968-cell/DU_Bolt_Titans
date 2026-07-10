import { useArmStore } from '../store/armStore';

export default function LogPanel() {
  const log = useArmStore((s) => s.log);

  return (
    <div className="panel log-panel">
      <div className="panel-header">
        <h2>Pipeline activity</h2>
      </div>
      <div className="log-list">
        {log.length === 0 && <div className="log-empty">No commands yet.</div>}
        {[...log].reverse().map((entry) => (
          <div key={entry.id} className={`log-entry log-${entry.level}`}>
            <span className="log-source">[{entry.source}]</span>
            <span className="log-message">{entry.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
