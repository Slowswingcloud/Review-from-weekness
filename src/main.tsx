import { createRoot } from "react-dom/client";
import { App } from "./app";
import { request } from "./io";
import "./style.css";
const root = createRoot(document.getElementById("root")!);
request("state")
  .then((r) => r.json())
  .then((initial) => root.render(<App initial={initial} />))
  .catch(() =>
    root.render(<p>无法读取本机资料库。请检查服务后刷新，原记录未被覆盖。</p>),
  );
