export function copyButtons() {
  const status = document.getElementById('copied');
  for (const button of document.querySelectorAll('.copy')) {
    let timer = 0;
    button.addEventListener('click', async () => {
      let done = true;
      try { await navigator.clipboard.writeText(button.dataset.copy); } catch { done = false; }
      button.textContent = done ? 'Copied' : 'Failed';
      status.textContent = done ? 'Copied' : 'Could not copy';
      clearTimeout(timer);
      timer = setTimeout(() => { button.textContent = 'Copy'; status.textContent = ''; }, 1800);
    });
  }
}
