import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { BrandMark } from '@/components/BrandMark';
import { useReducedMotion } from '@/components/Gummy';
import type { Stage3DProps } from '@/components/Stage3D';
import { usePalette } from '@/components/ui';
import { useColorScheme } from '@/components/useColorScheme';
import { PERSON_PALETTE } from '@/lib/personColors';
import type { Stage } from '@/lib/scene3d';

/** The 3D object of the welcome tour. Without WebGL, or offline on a first visit, the flat mark. */
export function Stage3D({ scene, count, tint, pokes = 0, rest, onReady }: Stage3DProps) {
  const c = usePalette();
  const dark = useColorScheme() === 'dark';
  const reduced = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<Stage>();
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    let live = true;
    let made: Stage | undefined;
    import('@/lib/scene3d')
      .then(({ createStage }) => {
        if (!live || !canvas.current) return;
        made = createStage(canvas.current, { dark, accent: c.accent, warm: c.warm, surface: c.surface, line: c.line, people: PERSON_PALETTE }, reduced, rest);
        setStage(made);
      })
      .catch(() => {
        if (!live) return;
        setFlat(true);
        onReady?.(true);
      });
    return () => {
      live = false;
      made?.dispose();
      setStage(undefined);
    };
  }, [dark, reduced]);

  useEffect(() => {
    if (!stage) return;
    stage.show(scene);
    if (tint) stage.setTint(tint);
    if (count !== undefined) stage.setCount(count);
  }, [stage, scene, tint, count]);

  useEffect(() => {
    if (!stage) return;
    // Two frames: the first picture is on screen.
    const id = requestAnimationFrame(() => requestAnimationFrame(() => onReady?.(false)));
    return () => cancelAnimationFrame(id);
  }, [stage]);

  useEffect(() => {
    if (pokes) stage?.poke();
  }, [pokes]);

  if (flat)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <BrandMark size={140} />
      </View>
    );
  return (
    <View style={{ flex: 1 }}>
      {/* A new canvas per theme: a disposed WebGL context can't be used again. */}
      <canvas key={`${dark}${reduced}`} ref={canvas} aria-hidden data-testid="stage" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'pan-y pinch-zoom', cursor: 'grab' }} />
    </View>
  );
}
