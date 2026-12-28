import { el, button, field, modal, busy, notify } from './utils.js';
import { api, upload } from './service.js';
import { manifestFor, showPackage } from './work-package-review.js';

const canEdit = (data) => !data.roles?.length || data.roles.some((role) => ['admin', 'operator', 'approver'].includes(role));

export function openImport(data, refresh) {
  const m = modal('Import HTML & media', 'Your uploaded report is read as data. Its scripts and external resources are never executed.');
  const html = el('input', { class: 'field-control', type: 'file', accept: '.html,.htm,text/html', name: 'html' });
  const media = el('input', { class: 'field-control', type: 'file', multiple: '', accept: 'image/jpeg,image/png,image/webp,video/mp4', name: 'media' });
  const progress = el('div', { role: 'status', class: 'flow-note', 'aria-live': 'polite' });
  const errors = el('div', { class: 'validation-errors', hidden: '', role: 'alert', tabindex: '-1' });
  m.content.append(el('div', { class: 'review-content' }, field('HTML plan or research report', html, 'Standard manifests import directly. Other reports open a guided repair screen.'), field('Accompanying images & videos', media, 'Use the filenames referenced in the HTML.'), progress, errors));
  const submit = button('Import and check files', () => busy(submit, async () => {
    errors.hidden = true; const file = html.files?.[0];
    if (!file) { errors.textContent = 'Choose an HTML file to import.'; errors.hidden = false; errors.focus(); return; }
    if (file.size > 20 * 1048576) { errors.textContent = 'This HTML is larger than 20 MB.'; errors.hidden = false; errors.focus(); return; }
    progress.textContent = 'Reading and validating your HTML…';
    let pack = (await api('work-package-import', { name: file.name, html: await file.text() })).package;
    const selected = Array.from(media.files || []);
    const counts = new Map(); selected.forEach((item) => counts.set(item.name, (counts.get(item.name) || 0) + 1));
    if ([...counts.values()].some((value) => value > 1)) throw new Error('Two selected files have the same name. Rename them before matching media.');
    const mediaMap = { ...(pack.mediaMap || {}) }; const manifest = manifestFor(pack);
    for (const item of selected) {
      const asset = await upload(item, (done, total) => { progress.textContent = `Uploading ${item.name} · ${Math.round(done / total * 100)}%`; });
      if (!data.media.some((a) => a.id === asset.id)) data.media.push(asset);
      for (const ref of (manifest.media || []).filter((entry) => entry.name === item.name)) mediaMap[ref.id] = asset.id;
    }
    if (selected.length) pack = (await api('work-package-repair', { packageId: pack.id, input: { mediaMap } })).package;
    progress.textContent = 'HTML and selected files saved. Opening review…'; m.close(); await refresh(); showPackage(pack, data, refresh);
  }), 'primary');
  submit.disabled = !canEdit(data); m.bottom.append(button('Cancel', m.close), submit);
}

export async function openPackage(packageId, data, refresh) {
  try { showPackage((await api('work-package-get', { packageId })).package, data, refresh); }
  catch (error) { notify(error.message); }
}
