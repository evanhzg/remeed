import type { ComponentRef, RefObject } from 'react';
import type { ScrollView } from 'react-native';

/** The web does it for the whole page: keepFieldInView, in components/ui. */
export function useFieldInView(_scroller: RefObject<ComponentRef<typeof ScrollView> | null>, _footer: number): void {}
