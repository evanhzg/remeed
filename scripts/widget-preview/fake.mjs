// A tiny fake of Scriptable's API: runs the generated widget script under Node
// and keeps what it built as a tree, for the tests and for render.mjs.
// Only what lib/widgetScript.ts uses; unknown calls throw, so it stays honest.

class Color {
  constructor(hex, alpha = 1) {
    this.hex = hex;
    this.alpha = alpha;
  }
  static dynamic(light, dark) {
    return { light, dark };
  }
  static white() {
    return new Color('#ffffff');
  }
}
class Size {
  constructor(width, height) {
    Object.assign(this, { width, height });
  }
}
class Point {
  constructor(x, y) {
    Object.assign(this, { x, y });
  }
}
class Rect {
  constructor(x, y, width, height) {
    Object.assign(this, { x, y, width, height });
  }
}
class Path {
  ops = [];
  move(p) {
    this.ops.push(['M', p.x, p.y]);
  }
  addLine(p) {
    this.ops.push(['L', p.x, p.y]);
  }
  addRoundedRect(r, rx) {
    this.ops.push(['R', r, rx]);
  }
}
class DrawContext {
  shapes = [];
  path = null;
  setFillColor(c) {
    this.fill = c;
  }
  setStrokeColor(c) {
    this.stroke = c;
  }
  setLineWidth(w) {
    this.width = w;
  }
  addPath(p) {
    this.path = p;
  }
  fillPath() {
    this.shapes.push({ type: 'path', ops: this.path.ops, fill: this.fill });
  }
  strokePath() {
    this.shapes.push({ type: 'path', ops: this.path.ops, stroke: this.stroke, width: this.width });
  }
  fillEllipse(r) {
    this.shapes.push({ type: 'ellipse', rect: r, fill: this.fill });
  }
  getImage() {
    return { drawing: this.shapes, size: this.size };
  }
}

class Text {
  constructor(text) {
    this.kind = 'text';
    this.text = text;
  }
}
class Stack {
  kind = 'stack';
  children = [];
  direction = 'row';
  align = 'center';
  add(node) {
    this.children.push(node);
    return node;
  }
  addText(t) {
    if (typeof t !== 'string') throw new TypeError(`addText: ${t}`);
    return this.add(new Text(t));
  }
  addDate(date) {
    return this.add({ kind: 'date', date, applyRelativeStyle() {} });
  }
  addImage(image) {
    return this.add({ kind: 'image', image });
  }
  addStack() {
    return this.add(new Stack());
  }
  addSpacer(length) {
    this.add({ kind: 'spacer', length });
  }
  layoutHorizontally() {
    this.direction = 'row';
  }
  layoutVertically() {
    this.direction = 'column';
  }
  centerAlignContent() {
    this.align = 'center';
  }
  topAlignContent() {
    this.align = 'flex-start';
  }
  setPadding(top, left, bottom, right) {
    this.padding = [top, right, bottom, left];
  }
}
class ListWidget extends Stack {
  constructor() {
    super();
    this.direction = 'column';
  }
  async presentMedium() {}
}

const fontOf = (weight) => (size) => ({ size, weight });

/**
 * Runs `code` as Scriptable would. `response` is what the feed answers
 * ({ status, body }) or 'fail' for no network.
 */
export async function runWidget(code, { response, family = 'medium', cache = {}, dark = false, token, screen = 390, parameter = null } = {}) {
  let widget;
  class Request {
    headers = {};
    response = { statusCode: 0 };
    constructor(url) {
      this.url = url;
    }
    async loadJSON() {
      if (response === 'fail') throw new Error('offline');
      if (token && this.headers['x-widget-token'] !== token) throw new Error('wrong token');
      this.response.statusCode = response.status;
      return response.body;
    }
  }
  const env = {
    Request,
    FileManager: {
      local: () => ({
        cacheDirectory: () => '/c',
        joinPath: (a, b) => `${a}/${b}`,
        fileExists: (p) => p in cache,
        readString: (p) => cache[p],
        writeString: (p, s) => (cache[p] = s),
      }),
    },
    Color,
    Font: {
      boldRoundedSystemFont: fontOf(700),
      semiboldRoundedSystemFont: fontOf(600),
      mediumRoundedSystemFont: fontOf(500),
    },
    Size,
    Point,
    Rect,
    Path,
    DrawContext,
    SFSymbol: { named: (name) => ({ image: { symbol: name } }) },
    Device: { isUsingDarkAppearance: () => dark, screenSize: () => new Size(screen, 844) },
    ListWidget,
    args: { widgetParameter: parameter },
    config: { runsInWidget: true, widgetFamily: family },
    Script: { setWidget: (w) => (widget = w), complete() {} },
  };
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  await new AsyncFunction(...Object.keys(env), code)(...Object.values(env));
  return { widget, cache };
}

/** Every node of the tree, depth first. */
export function nodes(node) {
  return [node, ...(node.children ?? []).flatMap(nodes)];
}
