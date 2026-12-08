import type {BlueprintExportV2} from './blueprintIO';

export const ROOM_CODE = /^[A-Za-z0-9_-]{16}$/;
export const MAX_GIFTS = 20;
export interface MachineGift {
  id: string;
  courseName: string;
  createdAt: string;
  blueprint: BlueprintExportV2;
}
export interface GiftRoom {
  code: string;
  createdAt: string;
  expiresAt: string;
  revision: number;
  gifts: MachineGift[];
}
