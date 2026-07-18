pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";

const el = (id) => document.getElementById(id);
const fileInput = el("fileInput");
const uploadDrop = el("uploadDrop");
const paperList = el("paperList");
const emptyState = el("emptyState");
const paperView = el("paperView");
const processingState = el("processingState");
const errorState = el("errorState");

let papers = [];
let activeId = null;
let nextId = 1;

function showOnly(node) {
  [emptyState, paperView, processingState, errorState].forEach(n => n.classList.add("hidden"));
  node.classList.remove("hidden");
}

function escapeHtml(str) {
  const d = document.createElement("div");
  d.textContent = str || "";
  return d.innerHTML;
}

function renderList() {
  if (!papers.length) {
    paperList.innerHTML = '<div class="empty-hint">Papers you summarize will appear here for this session.</div>';
    return;
  }
  paperList.innerHTML = "";
  papers.forEach(p => {
    const card = document.createElement("div");
    card.className = "paper-card" + (p.id === activeId ? " active" : "");
    const statusText = p.status === "processing" ? "summarizing…" : p.status === "failed" ? "failed" : (p.reading_time_minutes ? p.reading_time_minutes + " min read" : "done");
    card.innerHTML = `<div class="paper-card-title">${escapeHtml((p.summary && p.summary.title) || p.filename)}</div>
      <div class="paper-card-meta"><span class="status-dot ${p.status}"></span><span>${statusText}</span></div>`;
    card.addEventListener("click", () => selectPaper(p.id));
    paperList.appendChild(card);
  });
}

function selectPaper(id) {
  activeId = id;
  renderList();
  const p = papers.find(x => x.id === id);
  renderPaper(p);
}

function renderPaper(p) {
  if (p.status === "processing") {
    el("processingLabel").textContent = "Reading your paper…";
    el("processingSub").textContent = p.stage || "";
    showOnly(processingState);
    return;
  }
  if (p.status === "failed") {
    el("errorMessage").textContent = p.error || "Something went wrong while summarizing this paper.";
    showOnly(errorState);
    return;
  }
  const s = p.summary;
  el("paperTitle").textContent = s.title || p.filename;
  el("metaReading").textContent = `~${p.reading_time_minutes || "?"} min read`;
  el("metaDifficulty").textContent = s.difficulty || "—";
  el("metaPages").textContent = `${p.page_count || "?"} pages`;

  el("secOverview").textContent = s.overview || "";
  el("secMethodology").textContent = s.methodology || "";
  el("secResults").textContent = s.results || "";
  el("secLimitations").textContent = s.limitations || "";
  el("secConclusion").textContent = s.conclusion || "";

  const contribEl = el("secContributions");
  contribEl.innerHTML = "";
  (s.key_contributions || []).forEach(line => {
    const div = document.createElement("div");
    div.textContent = line;
    contribEl.appendChild(div);
  });

  const kwEl = el("keywordList");
  kwEl.innerHTML = "";
  (s.keywords || []).forEach(k => {
    const chip = document.createElement("div");
    chip.className = "keyword-chip";
    chip.textContent = k;
    kwEl.appendChild(chip);
  });

  el("downloadBtn").onclick = () => downloadSummary(p);
  el("deleteBtn").onclick = () => deletePaper(p.id);

  showOnly(paperView);
}

function downloadSummary(p) {
  const s = p.summary;
  const lines = [
    s.title || p.filename, "=".repeat((s.title || p.filename).length), "",
    `Reading time: ~${p.reading_time_minutes} min | Difficulty: ${s.difficulty || "—"}`, "",
    "OVERVIEW", s.overview || "", "",
    "KEY CONTRIBUTIONS", (s.key_contributions || []).map(l => "- " + l).join("\n"), "",
    "METHODOLOGY", s.methodology || "", "",
    "RESULTS", s.results || "", "",
    "LIMITATIONS", s.limitations || "", "",
    "CONCLUSION", s.conclusion || "", "",
    "KEYWORDS", (s.keywords || []).join(", ")
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = (s.title || p.filename).replace(/[^a-z0-9]+/gi, "_").slice(0, 60) + "_summary.txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function deletePaper(id) {
  papers = papers.filter(p => p.id !== id);
  activeId = null;
  renderList();
  showOnly(emptyState);
}

function cleanText(text) {
  return text.replace(/\s+/g, " ").trim();
}

function estimateReadingMinutes(charCount, wpm = 220) {
  const words = Math.max(Math.floor(charCount / 5), 1);
  return Math.max(1, Math.round(words / wpm));
}

/**
 * Extract text from a PDF, preserving line structure by grouping text items
 * with similar vertical position. Line structure is what lets nlp.js detect
 * section headers (Abstract / Introduction / Methodology / ...).
 */
async function extractPdfLines(file) {
  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
  const allLines = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const items = content.items;
    let currentY = null;
    let currentLine = [];
    const yTolerance = 2.5;
    for (const item of items) {
      const y = item.transform[5];
      if (currentY === null || Math.abs(y - currentY) > yTolerance) {
        if (currentLine.length) allLines.push(currentLine.map(it => it.str).join(" "));
        currentLine = [item];
        currentY = y;
      } else {
        currentLine.push(item);
      }
    }
    if (currentLine.length) allLines.push(currentLine.map(it => it.str).join(" "));
  }
  return {
    lines: allLines.map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean),
    pageCount: pdf.numPages,
  };
}

async function processFile(file) {
  if (file.type !== "application/pdf") {
    alert("Please upload a PDF file.");
    return;
  }
  const id = nextId++;
  const paper = { id, filename: file.name, status: "processing", stage: "Extracting text…" };
  papers.unshift(paper);
  activeId = id;
  renderList();
  showOnly(processingState);
  el("processingLabel").textContent = "Reading your paper…";
  el("processingSub").textContent = paper.stage;

  try {
    const { lines, pageCount } = await extractPdfLines(file);
    const fullText = lines.join(" ");
    const cleaned = cleanText(fullText);
    if (!cleaned) {
      throw new Error("No extractable text was found in this PDF. It may be a scanned image without a text layer.");
    }
    paper.page_count = pageCount;

    paper.stage = "Detecting sections & scoring sentences…";
    if (activeId === id) el("processingSub").textContent = paper.stage;
    // Let the UI paint the "processing" state before the (synchronous) NLP pass.
    await new Promise(r => setTimeout(r, 30));

    const summary = computeSummary(lines);
    summary.title = guessTitle(lines, file.name);

    paper.summary = summary;
    paper.reading_time_minutes = estimateReadingMinutes(cleaned.length);
    paper.status = "done";
  } catch (err) {
    paper.status = "failed";
    paper.error = err.message || String(err);
  }

  renderList();
  if (activeId === id) renderPaper(paper);
}

fileInput.addEventListener("change", (e) => {
  if (e.target.files[0]) processFile(e.target.files[0]);
  fileInput.value = "";
});
["dragover", "dragenter"].forEach(evt => uploadDrop.addEventListener(evt, e => { e.preventDefault(); uploadDrop.classList.add("dragover"); }));
["dragleave", "drop"].forEach(evt => uploadDrop.addEventListener(evt, e => { e.preventDefault(); uploadDrop.classList.remove("dragover"); }));
uploadDrop.addEventListener("drop", (e) => { const f = e.dataTransfer.files[0]; if (f) processFile(f); });
