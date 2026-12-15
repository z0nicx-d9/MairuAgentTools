
  // ---------- icons: which AI did the work, and what it worked in ----------
  function ico(name, cls = "") {
    const s = svgEl("svg", { class: `ico i-${name}${cls ? " " + cls : ""}`, "aria-hidden": "true", focusable: "false" });
    const u = svgEl("use");
    u.setAttribute("href", "#i-" + name);
    s.append(u);
    return s;
  }
  // A small tile holding one mark; `size` is the tile's side in px.
  function logoTile(name, size = 24, cls = "") {
    const t = el("span", "lt" + (cls ? " " + cls : ""));
    t.style.setProperty("--s", size + "px");
    t.append(ico(name));
    t.title = ICON_NAMES[name] || name;
    return t;
  }
  function logoStack(names, size = 16) {
    const s = el("span", "lts");
    for (const n of names) s.append(logoTile(n, size));
    return s;
  }
  // The AI maker from the model name. Runs that name no model come from Claude Code, so they read as Claude.
  const MAKERS = [
    [/opus|sonnet|haiku|fable|claude/i, "claude-color"], [/gpt|\bo[134](?:-|\b)|codex|openai|chatgpt/i, "openai"],
    [/gemini|gemma/i, "gemini-color"], [/qwen/i, "qwen-color"], [/deepseek/i, "deepseek-color"], [/mistral|codestral|devstral/i, "mistral-color"],
    [/llama|\bmeta\b/i, "meta-color"], [/grok/i, "grok"], [/kimi|moonshot/i, "kimi-color"], [/minimax/i, "minimax-color"],
    [/glm|zhipu/i, "zhipu-color"], [/doubao/i, "doubao-color"], [/perplexity|sonar/i, "perplexity-color"], [/copilot/i, "githubcopilot"],
    [/cursor/i, "cursor"], [/ollama/i, "ollama"],
  ];
  const makerOf = (model) => {
    const m = String(model || "");
    if (!m) return "claude-color";
    for (const [re, k] of MAKERS) if (re.test(m)) return k;
    return "sparkle";
  };
  // Tools, languages and services, read from what agents write: the step, its note, the agent's name, the run's title.
  // Brands first, then the plain kinds of work; the first matches win.
  const TOOLS = [
    ["unity", /\bunity\b|\bprefab|\bil2cpp\b|\burp\b/i], ["blender", /\bblender\b|\bbpy\b|\.blend\b/i], ["figma", /\bfigma\b/i],
    ["bevy", /\bbevy\b/i], ["godotengine", /\bgodot\b/i], ["unrealengine", /\bunreal\b/i],
    ["rust", /\brust\b|\bcargo\b|\bclippy\b|\brustls\b|\btokio\b|\.rs\b|arrow-rs/i],
    ["python", /\bpython\b|\bpip\b|\bpytest\b|\.py\b|\buv run\b|\bpandas\b|\bnumpy\b/i], ["jupyter", /\bjupyter|\.ipynb\b/i],
    ["typescript", /\btypescript\b|\.tsx?\b/i], ["react", /\breact\b/i], ["nodedotjs", /\bnode(?:\.?js)?\b|\bnpm\b|\bpnpm\b|\bjavascript\b/i],
    ["bun", /\bbun\b/i], ["deno", /\bdeno\b/i], ["tauri", /\btauri\b/i], ["electron", /\belectron\b/i],
    ["swift", /\bswift(?:ui)?\b/i], ["xcode", /\bxcode\b|\bios\b|\bipados\b/i], ["android", /\bandroid\b|\bapk\b|\badb\b/i],
    ["go", /\bgolang\b|\bgo (?:module|build|test)\b/i], ["kotlin", /\bkotlin\b/i], ["cplusplus", /\bc\+\+|\.cpp\b/i], ["dotnet", /\.net\b|\bc#|\bcsharp\b/i],
    ["github", /\bgithub\b|\bpr\b|pull request|\bmerged?\b|\bcommit\b|\bbranch\b|\brebase\b/i], ["git", /\bgit\b/i],
    ["docker", /\bdocker(?:file)?\b|\bcontainer\b/i], ["postgresql", /\bpostgres(?:ql)?\b/i], ["sqlite", /\bsqlite\b/i],
    ["duckdb", /\bduckdb\b/i], ["apacheparquet", /\bparquet\b/i], ["polars", /\bpolars\b/i], ["apachearrow", /\barrow\b/i],
    ["mongodb", /\bmongo/i], ["redis", /\bredis\b/i], ["supabase", /\bsupabase\b/i], ["firebase", /\bfirebase\b/i],
    ["eclipsemosquitto", /\bmosquitto\b|\bmqtt\b/i], ["grafana", /\bgrafana\b/i], ["influxdb", /\binflux/i],
    ["wine", /\bwine\b|\bsikarugir\b|\bcrossover\b/i], ["googlechrome", /\bchrome\b|\bbrowser\b/i],
    ["modelcontextprotocol", /\bmcp\b/i], ["notion", /\bnotion\b/i], ["discord", /\bdiscord\b/i], ["linear", /\blinear\b/i],
    ["vercel", /\bvercel\b/i], ["cloudflare", /\bcloudflare\b/i], ["obsidian", /\bobsidian\b/i], ["stripe", /\bstripe\b/i],
    ["search", /\bresearch\b|\bsearch|\bweb\b|\breferences?\b|\brefs?\b|\blook ?up\b|ค้นหา|หาข้อมูล/i],
    ["database", /\bdatabase\b|\bsql\b|\bdb\b|\bdataset\b|\bfeedstore\b|\bgorilla\b|\bingest\b|\bschema\b|\brows?\b|ฐานข้อมูล/i],
    ["analyst", /analy[sz]|\bbenchmark|\bmetrics?\b|\bstats?\b|\breport\b|\baudit\b|วิเคราะห์/i],
    ["gauge", /\bperf(?:ormance)?\b|\boptimi[sz]|\bprofil|\bfps\b|\blod\b|\bdraw calls?\b/i],
    ["test", /\btests?\b|\btesting\b|\bverify\b|\bqa\b|\bcheck\b|ทดสอบ|ตรวจ/i],
    ["image", /\bscreenshot|\bimage|\btexture|\.png\b|\brender|\bsprite|\bicons?\b|ภาพ/i],
    ["audio", /\bsound|\baudio\b|\bsfx\b|\bmusic\b|\bvoice\b|\btts\b|เสียง/i],
    ["palette", /\bart\b|\bmaterial|\bshader|\bcolou?r|\bstyle\b|\bdesign\b/i],
    ["map", /\bmap\b|\bterrain\b|\bbiome\b|\bworld\b|แมพ/i], ["game", /\bgame\b|\bplay\b|\bnpc\b|\bcombat\b|เกม/i],
    ["box", /\bbuild\b|\bexport\b|\bbundle\b|\bpackage\b|\brelease\b/i],
    ["terminal", /\bshell\b|\bterminal\b|\bscript\b|\bcli\b|\bbash\b|\bzsh\b/i],
    ["doc", /\breadme\b|\bdocs?\b|\bwrite.?up\b|\bsummary\b|\bplan\b/i],
  ];
  const BRANDS = new Set(TOOLS.slice(0, TOOLS.findIndex(([k]) => k === "search")).map(([k]) => k));
  const toolMemo = new Map();
  function toolsIn(text, max = 3) {
    const key = text + "|" + max;
    if (toolMemo.has(key)) return toolMemo.get(key);
    const out = [];
    for (const [k, re] of TOOLS) { if (out.length >= max) break; if (re.test(text)) out.push(k); }
    if (toolMemo.size > 4000) toolMemo.clear();
    toolMemo.set(key, out);
    return out;
  }
  const stepTools = (run, s, max = 2) => toolsIn(`${s.label} ${s.note} ${s.agent && s.agent !== run.agent ? s.agent : ""}`, max);
  function runTools(run, max = 3) {
    const seen = [];
    const add = (k) => { if (!seen.includes(k)) seen.push(k); };
    for (const s of run.steps) for (const k of stepTools(run, s)) add(k);
    for (const k of toolsIn(`${run.title} ${run.project}`)) add(k);
    // Brands say more than kinds of work, so they come first.
    seen.sort((a, b) => BRANDS.has(b) - BRANDS.has(a));
    return seen.slice(0, max);
  }
  // A step is a tool step when it works in something we can name; otherwise it is the model thinking and writing.
  const stepKind = (run, s) => (stepTools(run, s, 1).length ? "tool" : "llm");
  const stepIcon = (run, s) => stepTools(run, s, 1)[0] || makerOf(s.model || run.model);
  // The marks on a task card: which AI did it (agent cards) and what it worked in. Repaints only when the set changes.
  function paintLogos(foot, names, title) {
    let box = foot.querySelector(".card-logos");
    if (!names.length) { if (box) box.remove(); return; }
    if (!box) { box = el("span", "card-logos lts"); foot.insertBefore(box, foot.querySelector(".more-text")); }
    const key = names.join(",");
    if (box.dataset.key !== key) { box.dataset.key = key; box.replaceChildren(...names.map((n) => logoTile(n, 20))); }
    box.title = title || names.map((n) => ICON_NAMES[n] || n).join(", ");
  }
