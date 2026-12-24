import { useEffect, useState } from 'react';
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
  /** Stop drawing once nothing has moved for a few seconds (a picture inside a screen, not the tour). */
  rest?: boolean;
  /** Called once: the first picture is there, or (`flat`) there will be none. */
  onReady?: (flat: boolean) => void;
};

/** Native has no WebGL canvas here: the flat mark stands in (the 3D version is Stage3D.web.tsx). */
export function Stage3D({ onReady }: Stage3DProps) {
  useEffect(() => onReady?.(true), []);
  // Never taller than the place it is given: a low strip above a form.
  const [height, setHeight] = useState(0);
  return (
    <View onLayout={(e) => setHeight(e.nativeEvent.layout.height)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      {height ? <BrandMark size={Math.min(140, Math.round(height * 0.65))} /> : null}
    </View>
  );
}
