import { type ReactNode, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stage3D, type Stage3DProps } from '@/components/Stage3D';

let able: boolean | undefined;
/** Decoration must stay cheap: only with a real graphics chip, and never on a data-saver connection. */
function canDraw(): boolean {
  if (able !== undefined) return able;
  if (Platform.OS !== 'web' || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return (able = false);
  const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  // Some browsers draw in software without saying so above; the name of the "chip" gives it away.
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const chip = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'software';
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return (able = !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(chip));
}

/**
 * One of the welcome tour's 3D objects, inside a screen. It is decoration: hidden from
 * screen readers, loaded once the screen is up, and replaced by `fallback` (or nothing)
 * until it is drawn, without WebGL (or with a software one), or offline on a first visit.
 */
export function Prop3D({ size, fallback, ...stage }: Omit<Stage3DProps, 'rest' | 'onReady'> & { size: number; fallback?: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const [state, setState] = useState<'wait' | 'on' | 'flat'>(() => (canDraw() ? 'wait' : 'flat'));
  useEffect(() => {
    if (state === 'flat') return;
    const id = setTimeout(() => setMounted(true), 250);
    return () => clearTimeout(id);
  }, []);
  const on = state === 'on';
  // Nothing to show and nothing coming: no hole in the layout either.
  if (state === 'flat' && !fallback) return null;
  return (
    <View aria-hidden testID="prop3d" style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={[fade, { opacity: on ? 0 : 1 }]}>{fallback}</View>
      {mounted && state !== 'flat' ? (
        <View style={[StyleSheet.absoluteFill, fade, { opacity: on ? 1 : 0 }]}>
          <Stage3D rest {...stage} onReady={(flat) => setState(flat ? 'flat' : 'on')} />
        </View>
      ) : null}
    </View>
  );
}

const fade = Platform.OS === 'web' ? ({ transitionProperty: 'opacity', transitionDuration: '350ms' } as object) : {};
