import { describe, expect, it } from 'vitest';
import { validateAgentCommands } from './agentCommands';

describe('validateAgentCommands', () => {
  it('accepts a well-formed multi-step plan and forces source to "agent"', () => {
    const { commands, errors } = validateAgentCommands([
      { type: 'move_delta', deltaCm: { x: 2, y: 0, z: 0 } },
      { type: 'touch_key', key: '5' },
      { type: 'touch_key', key: '5' },
    ]);
    expect(errors).toEqual([]);
    expect(commands).toHaveLength(3);
    expect(commands.every((c) => c.source === 'agent')).toBe(true);
    expect(commands[0]).toMatchObject({ type: 'move_delta', delta: { x: 0.02, y: 0, z: 0 } });
  });

  it('rejects a touch_key with an out-of-range key label', () => {
    const { commands, errors } = validateAgentCommands([{ type: 'touch_key', key: '9' }]);
    expect(commands).toEqual([]);
    expect(errors[0]).toMatch(/invalid "key"/);
  });

  it('rejects an unknown command type rather than guessing', () => {
    const { commands, errors } = validateAgentCommands([{ type: 'delete_everything' as never }]);
    expect(commands).toEqual([]);
    expect(errors[0]).toMatch(/unknown or missing "type"/);
  });

  it('rejects a move_delta nudge beyond the single-step sanity cap', () => {
    const { commands, errors } = validateAgentCommands([{ type: 'move_delta', deltaCm: { x: 100, y: 0, z: 0 } }]);
    expect(commands).toEqual([]);
    expect(errors[0]).toMatch(/exceeds the 30cm/);
  });

  it('rejects a rotate_joint on an unknown joint name', () => {
    const { commands, errors } = validateAgentCommands([{ type: 'rotate_joint', joint: 'joint_9', degrees: 10 }]);
    expect(commands).toEqual([]);
    expect(errors[0]).toMatch(/invalid "joint"/);
  });

  it('rejects a rotate_joint beyond the single-step degree cap', () => {
    const { commands, errors } = validateAgentCommands([{ type: 'rotate_joint', joint: 'joint_1', degrees: 270 }]);
    expect(commands).toEqual([]);
    expect(errors[0]).toMatch(/exceeds the 180/);
  });

  it('converts degrees to radians correctly for an accepted rotate_joint', () => {
    const { commands } = validateAgentCommands([{ type: 'rotate_joint', joint: 'joint_1', degrees: 90 }]);
    expect(commands[0]).toMatchObject({ type: 'rotate_joint', joint: 'joint_1' });
    if (commands[0].type === 'rotate_joint') {
      expect(commands[0].deltaRad).toBeCloseTo(Math.PI / 2, 10);
    }
  });

  it('accepts a bare home command', () => {
    const { commands, errors } = validateAgentCommands([{ type: 'home' }]);
    expect(errors).toEqual([]);
    expect(commands).toEqual([{ type: 'home', source: 'agent' }]);
  });
});
