import { Fragment } from 'react';
import { Platform, Text, type TextStyle } from 'react-native';
import { usePalette } from '@/components/ui';

/**
 * Text in which every "remeed design" has its second word in the metallic accent:
 * electric blue, or the colours of the look drawn. Inside a Text, whose size and
 * font it takes. Without gradients (native, forced colours) it is a plain accent.
 */
export function DesignName({ children }: { children: string }) {
  const c = usePalette();
  const [base, sheen, shade] = c.metal;
  const metal =
    Platform.OS === 'web'
      ? ({
          backgroundImage: `linear-gradient(100deg, ${base} 8%, ${sheen} 46%, ${shade} 56%, ${base} 94%)`,
          WebkitBackgroundClip: 'text',
          backgroundClip: 'text',
          color: 'transparent',
        } as unknown as TextStyle)
      : { color: base };
  return children.split('remeed design').map((part, i) => (
    <Fragment key={i}>
      {i ? (
        <>
          {'remeed '}
          <Text style={metal}>design</Text>
        </>
      ) : null}
      {part}
    </Fragment>
  ));
}
