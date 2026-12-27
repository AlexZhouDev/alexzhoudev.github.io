(() => {
  "use strict";
  const pick = (selector, root = document) => root.querySelector(selector);
  const list = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  // The same public, static links feed the archive and the local command palette.
  // Search works on-device; no analytics, external script, or remote API is used.
  const cards = list(".project-card");
  const filterBar = pick("#filters");
  filterBar.hidden = false;
  list("[data-filter]", filterBar).forEach((button) => button.addEventListener("click", () => {
    const selection = button.dataset.filter;
    let visible = 0;
    for (const card of cards) {
      card.hidden = selection !== "all" && card.dataset.group !== selection;
      if (!card.hidden) visible++;
    }
    for (const item of list("[data-filter]", filterBar)) {
      item.setAttribute("aria-pressed", String(item === button));
    }
    pick("#filter-count").textContent = "显示 " + visible + " / " + cards.length + " 篇";
  }));

  const dialog = pick("#palette");
  const launch = pick("#palette-open");
  const query = pick("#palette-input");
  const results = pick("#palette-results");
  const resultStatus = pick("#palette-status");
  if (typeof dialog.showModal === "function") {
    const items = [
      { title: "什么是 Agent？", hint: "AI 入门 · WorkBuddy · 知识库", href: "#original" },
      ...cards.map((card) => ({
        title: pick("h3", card).textContent,
        hint: pick(".card-top span", card).textContent + " " + pick("p", card).textContent,
        href: pick("a", card).getAttribute("href"),
      })),
      { title: "全部技术笔记", hint: "归档 · 实战 · 技术", href: "tech/" },
      { title: "关于小周", hint: "关于 · 个人简介", href: "about.html" },
    ];
    let cursor = 0;
    let focusReturn = null;
    const mark = (target, scroll = false) => {
      const choices = list("a", results);
      if (!choices.length) return;
      cursor = (target + choices.length) % choices.length;
      choices.forEach((option, i) => option.classList.toggle("active", i === cursor));
      if (scroll) choices[cursor].scrollIntoView({ block: "nearest" });
    };
    const render = () => {
      const words = query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      const found = items.filter((item) => {
        const haystack = (item.title + " " + item.hint).toLocaleLowerCase();
        return words.every((word) => haystack.includes(word));
      });
      results.replaceChildren();
      for (const item of found) {
        const link = document.createElement("a");
        const hint = document.createElement("span");
        link.href = item.href;
        link.textContent = item.title;
        hint.textContent = item.hint;
        link.append(hint);
        link.addEventListener("click", () => dialog.close());
        results.append(link);
      }
      if (found.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = "没有匹配内容。试试 Agent、显卡或安卓。";
        results.append(empty);
      }
      resultStatus.textContent = found.length ? "找到 " + found.length + " 条" : "没有匹配内容";
      mark(0);
    };
    function open() {
      if (dialog.open) return;
      focusReturn = document.activeElement;
      query.value = "";
      render();
      dialog.showModal();
      query.focus();
    }
    launch.hidden = false;
    launch.addEventListener("click", open);
    query.addEventListener("input", render);
    query.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        mark(cursor + (event.key === "ArrowDown" ? 1 : -1), true);
      } else if (event.key === "Enter") {
        const link = list("a", results)[cursor];
        if (link) {
          event.preventDefault();
          link.click();
        }
      }
    });
    dialog.addEventListener("keydown", (event) => {
      // Search inputs may consume Escape to clear their text; close consistently.
      if (event.key === "Escape") {
        event.preventDefault();
        dialog.close();
      }
    });
    dialog.addEventListener("close", () => {
      if (focusReturn instanceof HTMLElement && focusReturn !== document.body) {
        focusReturn.focus({ preventScroll: true });
      }
    });
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right ||
          event.clientY < r.top || event.clientY > r.bottom) dialog.close();
    });
    document.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialog.open) dialog.close(); else open();
      }
    });
  }

  // All geometry is projected locally via Canvas 2D, including on devices without WebGL.
  const surface = pick("#signal");
  const canvas = pick("#field");
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;
  const buttons = list("[data-mode]");
  const toggle = pick("#motion-toggle");
  const modeLabel = pick("#scope-mode");
  const modeLink = pick("#scope-link");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const descriptions = [
    ["01 / AGENT", "Agent 入门", "#original"],
    ["02 / LOCAL", "本地模型笔记", "tech/my-ai-setup.html"],
    ["03 / SYSTEM", "设备与系统", "#projects"],
  ];
  const TAU = Math.PI * 2;
  const GOLD = Math.PI * (3 - Math.sqrt(5));
  let width = 0, height = 0, scale = 1, count = 0, mode = 0;
  let manualPause = false, inView = true, raf = 0, lastFrame = 0, activeTime = 0;
  let mouseX = 0, mouseY = 0, targetX = 0, targetY = 0;
  let reduced = motion.matches;

  const paused = () => manualPause || reduced;
  function toolbar() {
    toggle.textContent = reduced ? "已减少动效" : manualPause ? "播放动画" : "暂停动画";
    toggle.disabled = reduced;
    toggle.setAttribute("aria-pressed", String(paused()));
    toggle.title = reduced ? "遵循系统的减少动态效果设置" : "";
  }

  function draw(t) {
    ctx.clearRect(0, 0, width, height);
    const radius = Math.min(width, height) * .38;
    const centerX = width * .5;
    const centerY = height * .515;
    const rot = t * .00032 + mouseX * .52;
    const yaw = rot + (mode === 1 ? -.18 : .24);
    const pitch = (mode === 1 ? .59 : mode === 2 ? .57 : -.19) + mouseY * .37;
    const ch = Math.cos(yaw), sh = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const points = [];
    for (let i = 0; i < count; i++) {
      let x, y, z;
      if (mode === 0) {
        y = 1 - 2 * (i + .5) / count;
        const ring = Math.sqrt(1 - y * y);
        const angle = i * GOLD;
        const wave = 1 + .13 * Math.cos(y * 11 + angle * 3 + t * .0014);
        x = Math.cos(angle) * ring * wave * 1.22;
        z = Math.sin(angle) * ring * wave * .96;
        y *= .85;
      } else if (mode === 1) {
        const rows = Math.ceil(Math.sqrt(count / 1.4));
        const cols = Math.ceil(count / rows);
        const u = (i % cols) / (cols - 1) * 2 - 1;
        const v = Math.floor(i / cols) / (rows - 1) * 2 - 1;
        x = u * 1.42;
        z = v * 1.16;
        y = .23 * Math.sin(u * 7 + t * .0016) + .2 * Math.cos(v * 6 - u * 2 + t * .0011);
      } else {
        const segments = Math.ceil(count / 13);
        const u = i % segments / segments * TAU;
        const v = Math.floor(i / segments) / 13 * TAU + u * 2;
        const ring = .97 + .34 * Math.cos(v);
        x = ring * Math.cos(u);
        z = ring * Math.sin(u);
        y = .36 * Math.sin(v);
      }
      const a = ch * x - sh * z;
      const b = sh * x + ch * z;
      const sy = y * cp - b * sp;
      const sz = y * sp + b * cp;
      const factor = 2.95 / (3.05 - sz * .54);
      points.push([centerX + a * radius * factor, centerY + sy * radius * factor, sz]);
    }
    points.sort((a, b) => a[2] - b[2]);
    // Group distant and near signals for visible depth, without a GPU dependency.
    const colors = ["#53aa81", "#76d9aa", "#b4f58d", "#e4ffc7"];
    for (const [x, y, z] of points) {
      const c = Math.min(3, Math.max(0, Math.floor((z + 1.5) * 1.3)));
      const dot = Math.max(1.15, 1.55 + z * .65);
      ctx.fillStyle = colors[c];
      ctx.globalAlpha = .36 + c * .18;
      ctx.fillRect(x - dot / 2, y - dot / 2, dot, dot);
    }
    ctx.globalAlpha = 1;
  }
  function resize() {
    const box = surface.getBoundingClientRect();
    width = Math.max(1, Math.round(box.width));
    height = Math.max(1, Math.round(box.height));
    scale = Math.min(devicePixelRatio || 1, 1.75);
    count = width < 450 ? 760 : 1152;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    draw(activeTime);
  }
  function tick(now) {
    raf = 0;
    if (paused() || !inView || document.hidden) { lastFrame = 0; return; }
    if (!lastFrame || now - lastFrame >= 30) {
      activeTime += lastFrame ? Math.min(55, now - lastFrame) : 0;
      lastFrame = now;
      mouseX += (targetX - mouseX) * .105;
      mouseY += (targetY - mouseY) * .105;
      draw(activeTime);
    }
    raf = requestAnimationFrame(tick);
  }
  function sync() {
    if (!paused() && inView && !document.hidden) {
      if (!raf) raf = requestAnimationFrame(tick);
    } else {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      lastFrame = 0;
    }
  }
  function select(index) {
    mode = index;
    const [label, link, href] = descriptions[index];
    modeLabel.textContent = label;
    modeLink.href = href;
    const arrow = document.createElement("span");
    arrow.textContent = "↗";
    arrow.setAttribute("aria-hidden", "true");
    modeLink.replaceChildren(link + " ", arrow);
    buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(i === mode)));
    draw(activeTime);
  }
  for (const [i, b] of buttons.entries()) b.addEventListener("click", () => select(i));
  toggle.addEventListener("click", () => {
    manualPause = !manualPause;
    toolbar();
    sync();
  });
  const onMotionChange = (e) => {
    reduced = e.matches;
    toolbar();
    sync();
  };
  if (motion.addEventListener) motion.addEventListener("change", onMotionChange);
  surface.addEventListener("pointermove", (e) => {
    if (paused() || e.pointerType === "touch") return;
    const box = surface.getBoundingClientRect();
    targetX = (e.clientX - box.left) / box.width * 2 - 1;
    targetY = (e.clientY - box.top) / box.height * 2 - 1;
  });
  surface.addEventListener("pointerleave", () => { targetX = targetY = 0; });
  if ("IntersectionObserver" in window) new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    sync();
  }).observe(surface);
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(surface);
  else addEventListener("resize", resize);
  document.addEventListener("visibilitychange", sync);
  resize();
  surface.dataset.ready = "true";
  pick("#scope-modes").hidden = false;
  toggle.hidden = false;
  toolbar();
  sync();
})();
