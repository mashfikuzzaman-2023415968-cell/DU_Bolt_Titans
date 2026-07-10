import { z } from "zod";
import { JOINT_NAMES } from "@/lib/urdf/jointNames";

/**
 * The one structured command schema every input method (dashboard, joystick,
 * keyboard, voice, autopilot, and — if built — the agentic layer) must
 * produce. Nothing downstream trusts unparsed input: dispatchCommand()
 * always runs it through this Zod schema first (see lib/commands/commandBus.ts).
 */

export const CommandSourceSchema = z.enum([
  "dashboard",
  "joystick",
  "keyboard",
  "voice",
  "autopilot",
  "agent",
]);
export type CommandSource = z.infer<typeof CommandSourceSchema>;

export const Vec3Schema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
});

export const MotionCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("moveTo"),
    target: Vec3Schema,
    source: CommandSourceSchema,
  }),
  z.object({
    type: z.literal("jog"),
    delta: z.object({
      x: z.number().finite().optional(),
      y: z.number().finite().optional(),
      z: z.number().finite().optional(),
    }),
    source: CommandSourceSchema,
  }),
  z.object({
    type: z.literal("rotateJoint"),
    joint: z.enum(JOINT_NAMES),
    deltaDeg: z.number().finite(),
    source: CommandSourceSchema,
  }),
  z.object({
    type: z.literal("touchKey"),
    key: z.enum(["1", "2", "3", "4", "5", "6"]),
    source: CommandSourceSchema,
  }),
  z.object({
    type: z.literal("resetHome"),
    source: CommandSourceSchema,
  }),
]);

export type MotionCommand = z.infer<typeof MotionCommandSchema>;
