import { useEffect, useRef, useState, type PointerEvent } from "react";
import { drawPdf } from "./documents";
import { imageURL } from "./io";
import type { Area, Doc, Mark } from "./model";
export type Tool = "选择" | Area["style"];
function Pdf({ file, p }: { file: string; p: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, set] = useState("");
  useEffect(() => {
    let alive = true;
    const canvas = document.createElement("canvas");
    drawPdf(file, p, canvas)
      .then(() => {
        if (!alive || !ref.current) return;
        const dest = ref.current;
        dest.width = canvas.width;
        dest.height = canvas.height;
        dest.getContext("2d")!.drawImage(canvas, 0, 0);
      })
      .catch(() => set("无法绘制 PDF，可切换文字视图"));
    return () => {
      alive = false;
    };
  }, [file, p]);
  return error ? <p>{error}</p> : <canvas ref={ref} />;
}
export function Original({
  doc,
  p,
  text = false,
}: {
  doc: Doc;
  p: number;
  text?: boolean;
}) {
  const page = doc.pages[p];
  if (!text && doc.format === "pdf") return <Pdf file={doc.file} p={p} />;
  return (
    <div className={"reading " + (!page.text ? "pic" : "")}>
      {page.text ? (
        <div>{page.text}</div>
      ) : text ? (
        <small>尚无文字</small>
      ) : null}
      {!text &&
        page.images?.map((i, n) => (
          <img key={n} alt="原文插图" src={imageURL(i)} />
        ))}
    </div>
  );
}
function Stroke({ a, hot = false }: { a: Area; hot?: boolean }) {
  const x = a.x * 1000,
    y = a.y * 1000,
    w = a.w * 1000,
    h = a.h * 1000;
  const color = hot ? "#0b8870" : "#da5745";
  if (a.style === "画笔")
    return (
      <polyline
        points={a.path}
        stroke={color}
        strokeWidth={3}
        fill="none"
        strokeLinecap="round"
      />
    );
  if (a.style === "红叉")
    return (
      <path
        stroke={color}
        strokeWidth={4}
        d={
          "M" +
          x +
          " " +
          y +
          "l" +
          w +
          " " +
          h +
          "m0 -" +
          h +
          "l-" +
          w +
          " " +
          h
        }
      />
    );
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      fill={a.style === "高亮" ? "#ffc431" : color}
      fillOpacity={a.style === "高亮" ? 0.35 : 0.06}
      stroke={a.style === "高亮" ? "none" : color}
      strokeWidth={3}
    />
  );
}
type Props = {
  doc: Doc;
  p: number;
  marks: Mark[];
  tool: Tool;
  text: boolean;
  focus: string;
  select: (v: string) => void;
  draw: (a: Area) => void;
};
export function Paper({
  doc,
  p,
  marks,
  tool,
  text,
  focus,
  select,
  draw,
}: Props) {
  const start = useRef<[number, number] | null>(null),
    [line, set] = useState<Area>();
  const point = (e: PointerEvent): [number, number] => {
    const b = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)),
      Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)),
    ];
  };
  const active = tool !== "选择";
  function down(e: PointerEvent) {
    if (!active) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const [x, y] = (start.current = point(e));
    set({
      style: tool,
      x,
      y,
      w: 0,
      h: 0,
      path: Math.round(x * 1000) + "," + Math.round(y * 1000),
    });
  }
  function move(e: PointerEvent) {
    if (!start.current || !line) return;
    const [x, y] = point(e),
      [a, b] = start.current;
    set({
      ...line,
      x: Math.min(a, x),
      y: Math.min(b, y),
      w: Math.abs(a - x),
      h: Math.abs(b - y),
      path:
        line.style === "画笔"
          ? line.path + " " + Math.round(x * 1000) + "," + Math.round(y * 1000)
          : undefined,
    });
  }
  function up(e: PointerEvent) {
    if (!active) {
      const t = window.getSelection()?.toString().trim();
      if (t) select(t);
      return;
    }
    start.current = null;
    if (line && (line.w > 0.003 || line.h > 0.003)) draw(line);
    else if (line && tool === "红叉") draw({ ...line, w: 0.04, h: 0.04 });
    set(undefined);
  }
  return (
    <div
      className={"paper " + (active ? "drawing" : "")}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null;
        set(undefined);
      }}
    >
      <Original doc={doc} p={p} text={text} />
      <svg
        className="overlay"
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
      >
        {marks.map(
          (m) =>
            m.area && <Stroke key={m.id} a={m.area} hot={focus === m.id} />,
        )}
        {line && <Stroke a={line} hot />}
      </svg>
    </div>
  );
}
