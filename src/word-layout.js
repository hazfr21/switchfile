// A conversion always gets a fresh, fully resolved Word flow. Work only on that
// in-memory copy, before layout, so text stays selectable and images stay intact.
function plainBlank(p) {
  const style = p.properties;
  return !style.borders && !style.shading && !style.frame && !style.numbering &&
    !style.pageBreakBefore && !style.keepNext && !p.bookmarks?.length &&
    Object.keys(p).every(k => k === "runs" || k === "properties") &&
    p.runs.every(r => !(r.text??"").trim() && Object.keys(r).every(k => k === "text" || k === "properties"));
}

function compactBreaks(flow) {
  const body = [];
  const offsets = [0];
  const boundaries = new Set(flow.sections.map(section => section.endIndex));
  let afterBreak = false;
  for (const [i, block] of flow.body.entries()) {
    if (boundaries.has(i)) afterBreak = false;
    const p = block.paragraph;
    // Never trim the cover, cross a section boundary, or remove a hard break.
    if (afterBreak && p && plainBlank(p) && !boundaries.has(i+1)) {
      offsets.push(body.length);
      continue;
    }
    if (p && (afterBreak || p.properties.pageBreakBefore)) {
      p.properties = {...p.properties,spacingBefore:0};
    }
    body.push(block);
    offsets.push(body.length);
    afterBreak = !!p?.runs.at(-1)?.pageBreak;
  }
  flow.body = body;
  flow.sections = flow.sections.map(section => ({...section,endIndex:offsets[section.endIndex]}));
}

function adjust(blocks, options, main=false) {
  for (const block of blocks) {
    if (block.image && options.hideBorders) delete block.image.outline;
    if (block.table) {
      for (const row of block.table.rows) for (const cell of row.cells) adjust(cell.content,options);
    }
    const p=block.paragraph;
    if (!p) continue;
    if (options.hideBorders) {
      for (const run of p.runs) if (run.inlineImage) delete run.inlineImage.outline;
    }
    if (!main) continue;
    const style=p.properties;
    if (options.evenSpaces && style.alignment==="both") {
      p.properties={...style,alignment:style.bidi?"right":"left"};
    }
    if (options.reduceGaps && !style.keepNext && p.runs.some(r=>r.text?.trim())) {
      // Keep headings with following text and avoid single lines on a new page.
      const heading=style.outlineLevel<9;
      p.properties={...p.properties,widowControl:true,...(heading?{keepNext:true}:{})};
    }
  }
}

export function wordLayout(flow,options={}) {
  if (options.reduceGaps) compactBreaks(flow);
  if (options.reduceGaps || options.evenSpaces || options.hideBorders) adjust(flow.body,options,true);
  if (options.hideBorders) {
    for (const group of [flow.headersFooters, flow.footnotes, flow.endnotes]) {
      if (group) for (const blocks of group.values()) adjust(blocks,options);
    }
  }
  // Use Word's line fitting and font metrics. Treat a manual line ending as
  // the end of a justified line instead of stretching it across the column.
  return {layoutProfile:"word",doNotExpandShiftReturn:true};
}
