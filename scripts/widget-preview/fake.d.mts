export type Node = {
  kind: 'stack' | 'text' | 'date' | 'image' | 'spacer';
  children?: Node[];
  text?: string;
  date?: Date;
  url?: string;
  image?: { symbol?: string; drawing?: unknown[] };
};
export function runWidget(
  code: string,
  options: { response: { status: number; body: unknown } | 'fail'; family?: string; cache?: Record<string, string>; dark?: boolean; token?: string; screen?: number; parameter?: string | null },
): Promise<{ widget: Node; cache: Record<string, string> }>;
export function nodes(node: Node): Node[];
