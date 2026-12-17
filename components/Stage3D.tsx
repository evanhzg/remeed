import { useEffect } from 'react';
import { View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import type { SceneId } from '@/lib/scene3d';

export type Stage3DProps = {
  scene: SceneId;
  /** What the scene counts (tablets left, people). */
  count?: number;
  tint?: string;
  /** Each change pokes the object, like a tap on it. */
  pokes?: number;
  /** Called once: the first picture is there, or there will be none. */
  onReady?: () => void;
};

/** Native has no WebGL canvas here: the flat mark stands in (the 3D version is Stage3D.web.tsx). */
export function Stage3D({ onReady }: Stage3DProps) {
  useEffect(() => onReady?.(), []);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      <BrandMark size={140} />
    </View>
  );
}
