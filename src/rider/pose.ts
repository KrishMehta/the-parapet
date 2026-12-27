/** Contacts are in world metres. The forward direction in rider space is -Z. */
export interface Contact {
  x: number;
  y: number;
  z: number;
  /** Fixed world angle in radians during a planted turn. */
  heading?: number;
}

export type RiderState = 'idle' | 'move' | 'balance' | 'reach' | 'hang' | 'pull' | 'fall' | 'greet' | 'exchange';

export interface RiderPose {
  state?: RiderState;
  /** Keep both original boots until the exchange starts. */
  untraded?: boolean;
  speed?: number;
  vertical?: number;
  /** Signed load to the rider's right, normalized to [-1, 1]. */
  wind?: number;
  balance?: number;
  pack?: number;
  /** Normalized amounts. */
  crouch?: number;
  grip?: number;
  progress?: number;
  /** Radians, left heel contact at 0, right heel at pi. */
  phase?: number;
  slope?: number;
  /** Where an onlooker directs their attention, in local radians. */
  gaze?: { yaw: number; pitch: number; smile?: number };
  /** Lip targets and sole centres beneath the ankles, including swing height. */
  leftHand?: Contact;
  rightHand?: Contact;
  leftFoot?: Contact;
  rightFoot?: Contact;
}

export const presets = [
  { name: 'Violet Sorrengail', body: 'f' },
  { name: 'Rhiannon Matthias', body: 'f' },
  { name: 'Ridoc Gamlyn', body: 'm' },
  { name: 'Sawyer Henrick', body: 'm' },
  { name: 'Jack Barlowe', body: 'm' },
  { name: 'Dain Aetos', body: 'm' },
  { name: 'Imogen Cardulo', body: 'f' },
  { name: 'Bodhi Durran', body: 'm' },
  { name: 'Xaden Riorson', body: 'm' },
  { name: 'Garrick Tavis', body: 'm' },
  { name: 'Liam Mairi', body: 'm' }
] as const;
