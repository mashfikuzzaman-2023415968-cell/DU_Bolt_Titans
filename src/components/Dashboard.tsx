import { useArmStore } from '../store/armStore';
import { IK_CHAIN } from '../lib/ik';

const JOINT_LABELS: Record<string, string> = {
  joint_1: 'J1 base yaw',
  joint_2: 'J2 shoulder',
  joint_3: 'J3 elbow',
  joint_4: 'J4 forearm roll',
  joint_5: 'J5 wrist pitch',
  joint_6: 'J6 tool roll',
  stylus_pitch: 'J7 stylus pitch',
};

function deg(rad: number): string {
  return ((rad * 180) / Math.PI).toFixed(1);
}

export default function Dashboard() {
  const jointAngles = useArmStore((s) => s.jointAngles);
  const tipPosition = useArmStore((s) => s.tipPosition);
  const busy = useArmStore((s) => s.busy);
  const activeSource = useArmStore((s) => s.activeSource);

  return (
    <div className="panel">
      <div className="panel-header">
        <h2>Dashboard</h2>
        <span className={`status-pill ${busy ? 'status-busy' : 'status-idle'}`}>
          {busy ? `moving (${activeSource})` : 'idle'}
        </span>
      </div>

      <div className="dashboard-section">
        <h3>End-effector (stylus tip)</h3>
        <div className="xyz-row">
          <span>x: {tipPosition.x.toFixed(4)} m</span>
          <span>y: {tipPosition.y.toFixed(4)} m</span>
          <span>z: {tipPosition.z.toFixed(4)} m</span>
        </div>
      </div>

      <div className="dashboard-section">
        <h3>Joint angles</h3>
        <table className="joint-table">
          <tbody>
            {IK_CHAIN.map((name) => (
              <tr key={name}>
                <td>{JOINT_LABELS[name] ?? name}</td>
                <td>{deg(jointAngles[name] ?? 0)}°</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
