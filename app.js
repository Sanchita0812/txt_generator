(() => {
  'use strict';

  /* ── DOM refs ─────────────────────────────────── */
  const inputArea = document.getElementById('input-area');
  const charCounter = document.getElementById('char-counter');
  const btnGenerate = document.getElementById('btn-generate');
  const btnDownload = document.getElementById('btn-download');
  const btnClear = document.getElementById('btn-clear');
  const toggleTrim = document.getElementById('toggle-trim');
  const toggleLabel = document.getElementById('toggle-label');
  const previewList = document.getElementById('preview-list');
  const validationBanner = document.getElementById('validation-banner');
  const validationList = document.getElementById('validation-list');
  const toast = document.getElementById('toast');
  const toastIcon = document.getElementById('toast-icon');
  const toastMsg = document.getElementById('toast-msg');
  const statFiles = document.getElementById('stat-files');
  const statChars = document.getElementById('stat-chars');
  const statWarnings = document.getElementById('stat-warnings');
  const fileBadge = document.getElementById('file-badge');

  /* ── State ────────────────────────────────────── */
  let parsedFiles = [];   // { filename, content, warnings[] }
  let autoTrim = true;
  let toastTimer = null;

  /* ── Toggle auto-trim ─────────────────────────── */
  toggleTrim.addEventListener('click', () => {
    autoTrim = !autoTrim;
    toggleTrim.classList.toggle('on', autoTrim);
    toggleLabel.textContent = autoTrim ? 'Auto-trim: On' : 'Auto-trim: Off';
    if (parsedFiles.length) renderPreview(parsedFiles);
  });

  /* ── Char counter + parsing triggers ───────────── */
  function onInputChange() {
    const len = inputArea.value.length;
    charCounter.textContent = len.toLocaleString() + ' chars';
    debounceParse();
  }

  inputArea.addEventListener('input', onInputChange);
  inputArea.addEventListener('change', onInputChange);
  inputArea.addEventListener('keyup', onInputChange);

  // Catch clipboard paste — need to wait a tick for value to update
  inputArea.addEventListener('paste', () => {
    setTimeout(onInputChange, 0);
  });

  /* ── Parse ────────────────────────────────────── */
  function parseInput(raw) {
    const results = [];

    // Split on "File Name:" boundary (case-insensitive)
    // We keep text before first "File Name:" as preamble (ignored)
    const chunks = raw.split(/(?=^[ \t]*File Name\s*:)/mi);

    for (const chunk of chunks) {
      const trimmedChunk = chunk.trim();
      if (!trimmedChunk) continue;

      // Must contain "File Name:"
      const fileNameMatch = trimmedChunk.match(/^[ \t]*File Name\s*:\s*(.+)$/mi);
      if (!fileNameMatch) continue;

      const warnings = [];
      let filename = fileNameMatch[1].trim();

      // Validate / fix filename
      if (!filename) {
        warnings.push('Missing filename after "File Name:"');
        filename = `unnamed_${results.length + 1}.txt`;
      } else {
        if (!filename.includes('.')) {
          filename += '.txt';
          warnings.push(`Auto-appended .txt extension → "${filename}"`);
        }
      }

      // Extract content: everything after "Content:" marker
      const contentMatch = trimmedChunk.match(/^[ \t]*Content\s*:\s*\n?([\s\S]*)$/mi);
      let content = '';
      if (contentMatch) {
        content = contentMatch[1];
        if (autoTrim) content = content.trim();
        if (!content) warnings.push('Content section is empty');
      } else {
        warnings.push('No "Content:" marker found for this entry');
      }

      results.push({ filename, content, warnings });
    }

    return results;
  }

  /* ── Debounce ─────────────────────────────────── */
  let debounceTimer;
  function debounceParse() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      parsedFiles = parseInput(inputArea.value);
      updateStats();
      renderValidation();
      renderPreview(parsedFiles);
      btnGenerate.disabled = parsedFiles.length === 0;
      btnDownload.disabled = parsedFiles.length === 0;
    }, 300);
  }

  /* ── Stats ────────────────────────────────────── */
  function updateStats() {
    const totalChars = parsedFiles.reduce((s, f) => s + f.content.length, 0);
    const totalWarns = parsedFiles.reduce((s, f) => s + f.warnings.length, 0);
    statFiles.textContent = parsedFiles.length;
    statChars.textContent = totalChars.toLocaleString();
    statWarnings.textContent = totalWarns;
    fileBadge.textContent = parsedFiles.length + ' files';
    fileBadge.style.display = parsedFiles.length ? '' : 'none';
  }

  /* ── Validation banner ────────────────────────── */
  function renderValidation() {
    const allWarnings = [];
    parsedFiles.forEach(f => {
      f.warnings.forEach(w => allWarnings.push(`[${f.filename}] ${w}`));
    });

    if (allWarnings.length === 0) {
      validationBanner.style.display = 'none';
      return;
    }

    validationList.innerHTML = allWarnings.map(w => `<li>${escapeHtml(w)}</li>`).join('');
    validationBanner.style.display = '';
    validationBanner.classList.toggle('has-errors', allWarnings.some(w =>
      w.includes('Missing') || w.includes('No "Content:"')
    ));
  }

  /* ── Preview render ───────────────────────────── */
  function renderPreview(files) {
    if (files.length === 0) {
      previewList.innerHTML = emptyStateHTML();
      return;
    }

    previewList.innerHTML = files.map((f, i) => {
      const preview = f.content.slice(0, 90) + (f.content.length > 90 ? '…' : '');
      const hasWarn = f.warnings.length > 0;
      const metaLabel = `${f.content.length.toLocaleString()} chars`;

      return `
        <div class="file-card${hasWarn ? ' warn' : ''}" style="animation-delay:${i * 30}ms">
          <div class="file-icon">
            ${iconFile()}
          </div>
          <div class="file-info">
            <div class="file-name" title="${escapeHtml(f.filename)}">${escapeHtml(f.filename)}</div>
            <div class="file-preview">${escapeHtml(preview) || '<em style="opacity:.5">empty content</em>'}</div>
          </div>
          <span class="file-meta">${metaLabel}</span>
        </div>`;
    }).join('');
  }

  function emptyStateHTML() {
    return `
      <div class="empty-state">
        ${iconPaste()}
        <div>
          <div style="font-weight:600;margin-bottom:.3rem;color:var(--text-muted)">Nothing parsed yet</div>
          Paste your caption block on the left and it will appear here automatically.
        </div>
      </div>`;
  }

  /* ── Generate + Download ──────────────────────── */
  btnGenerate.addEventListener('click', () => {
    if (parsedFiles.length === 0) return;
    showToast('success', `${parsedFiles.length} file${parsedFiles.length !== 1 ? 's' : ''} ready — click Download ZIP`);
    // Visual confirmation pulse on preview
    previewList.querySelectorAll('.file-card').forEach((el, i) => {
      el.style.borderColor = 'rgba(167,139,250,.4)';
      setTimeout(() => (el.style.borderColor = ''), 800 + i * 50);
    });
  });

  btnDownload.addEventListener('click', async () => {
    if (parsedFiles.length === 0) return;

    if (typeof JSZip === 'undefined') {
      showToast('error', 'JSZip failed to load. Check your internet connection.');
      return;
    }

    const icon = btnDownload.querySelector('svg');
    icon.classList.add('spinning');
    btnDownload.disabled = true;

    try {
      const zip = new JSZip();
      parsedFiles.forEach(f => zip.file(f.filename, f.content));

      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'captions.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast('success', `Downloaded captions.zip (${parsedFiles.length} files)`);
    } catch (err) {
      showToast('error', 'ZIP generation failed: ' + err.message);
    } finally {
      icon.classList.remove('spinning');
      btnDownload.disabled = parsedFiles.length === 0;
    }
  });

  btnClear.addEventListener('click', () => {
    inputArea.value = '';
    parsedFiles = [];
    charCounter.textContent = '0 chars';
    updateStats();
    renderValidation();
    renderPreview([]);
    btnGenerate.disabled = true;
    btnDownload.disabled = true;
    inputArea.focus();
  });

  /* ── Toast ────────────────────────────────────── */
  function showToast(type, message) {
    clearTimeout(toastTimer);
    toast.className = `show ${type}`;
    toastIcon.innerHTML = type === 'success' ? iconCheck() : iconX();
    toastMsg.textContent = message;
    toastTimer = setTimeout(() => { toast.className = type; }, 3200);
  }

  /* ── SVG helpers ──────────────────────────────── */
  function iconFile() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
      <polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/>
      <line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`;
  }

  function iconPaste() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/>
      <rect x="9" y="3" width="6" height="4" rx="2"/>
      <line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>`;
  }

  function iconCheck() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="20 6 9 17 4 12"/></svg>`;
  }

  function iconX() {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
  }

  /* ── Utils ────────────────────────────────────── */
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ── Init ─────────────────────────────────────── */
  renderPreview([]);
  statFiles.textContent = '0';
  statChars.textContent = '0';
  statWarnings.textContent = '0';
  fileBadge.style.display = 'none';
  btnGenerate.disabled = true;
  btnDownload.disabled = true;

})();
