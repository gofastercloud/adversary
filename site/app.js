// Interactive showcase controls for ADVERSARY (vanilla JS, strict CSP compatible).

function initHeaderScroll() {
  const header = document.getElementById('site-header');
  if (!header) return;

  const update = () => {
    header.classList.toggle('is-scrolled', window.scrollY > 24);
  };

  update();
  window.addEventListener('scroll', update, { passive: true });
}

function initArtGallery() {
  const featuredImg = document.getElementById('art-featured-img');
  const featuredTitle = document.getElementById('art-featured-title');
  const featuredCaption = document.getElementById('art-featured-caption');
  const thumbs = [...document.querySelectorAll('.art-thumb[data-art-src]')];

  if (!featuredImg || !featuredTitle || !featuredCaption || thumbs.length === 0) return;

  const selectThumb = (btn) => {
    const { artSrc, artTitle, artCaption, artAlt } = btn.dataset;
    if (!artSrc) return;

    featuredImg.src = artSrc;
    featuredImg.alt = artAlt || artTitle || '';
    featuredTitle.textContent = artTitle || '';
    featuredCaption.textContent = artCaption || '';

    for (const item of thumbs) {
      const active = item === btn;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-pressed', active ? 'true' : 'false');
    }
  };

  for (const btn of thumbs) {
    btn.addEventListener('click', () => selectThumb(btn));
  }
}

function initAudioPreviews() {
  const buttons = [...document.querySelectorAll('.audio-btn[data-audio-src]')];
  if (buttons.length === 0) return;

  let activeAudio = null;
  let activeButton = null;

  const setRowState = (btn, playing, statusText) => {
    const row = btn.closest('.audio-row');
    const status = row?.querySelector('.audio-status');
    btn.textContent = playing ? 'Pause' : 'Play';
    btn.classList.toggle('is-playing', playing);
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    if (row) row.classList.toggle('is-playing', playing);
    if (status && statusText) status.textContent = statusText;
  };

  const stopActive = (statusText = 'Paused') => {
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    }
    if (activeButton) {
      setRowState(activeButton, false, statusText);
    }
    activeAudio = null;
    activeButton = null;
  };

  for (const btn of buttons) {
    btn.addEventListener('click', async () => {
      const src = btn.dataset.audioSrc;
      if (!src) return;

      // Toggle off if already playing this track
      if (activeButton === btn && activeAudio && !activeAudio.paused) {
        stopActive('Paused');
        return;
      }

      stopActive('Ready');

      const audio = new Audio(src);
      activeAudio = audio;
      activeButton = btn;
      setRowState(btn, true, 'Playing');

      audio.addEventListener('ended', () => {
        if (activeButton === btn) {
          setRowState(btn, false, 'Finished');
          activeAudio = null;
          activeButton = null;
        }
      });

      audio.addEventListener('error', () => {
        if (activeButton === btn) {
          setRowState(btn, false, 'Unavailable');
          activeAudio = null;
          activeButton = null;
        }
      });

      try {
        await audio.play();
      } catch {
        if (activeButton === btn) {
          setRowState(btn, false, 'Blocked');
          activeAudio = null;
          activeButton = null;
        }
      }
    });
  }
}

initHeaderScroll();
initArtGallery();
initAudioPreviews();
