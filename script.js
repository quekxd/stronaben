// ========================================================
// 1. ZARZĄDZANIE UKŁADEM I DRAG & DROP (PRZECIĄGANIE I OPUSZCZANIE)
// ========================================================

const DEFAULT_LAYOUT = {
    'slot-0': 'panel-slider',
    'slot-1': 'panel-age',
    'slot-2': 'panel-quote',
    'slot-3': 'panel-treat',
    'slot-4': 'panel-music'
};

// Załaduj zapisany układ przed startem
applySavedLayout();

function applySavedLayout() {
    try {
        const saved = JSON.parse(localStorage.getItem('benPanelsLayout'));
        if (saved) {
            Object.keys(saved).forEach(slotId => {
                const slot = document.getElementById(slotId);
                const panel = document.getElementById(saved[slotId]);
                if (slot && panel) {
                    slot.appendChild(panel);
                }
            });

            // Upewnij się, że każdy nowy panel (np. panel-music) ma swój slot, nawet jeśli stary zapis go nie uwzględniał
            const allSlots = Array.from(document.querySelectorAll('.panel-slot'));
            const emptySlots = allSlots.filter(s => !s.querySelector('.app-panel'));
            Object.values(DEFAULT_LAYOUT).forEach(panelId => {
                const panel = document.getElementById(panelId);
                if (panel && !panel.closest('.panel-slot') && emptySlots.length > 0) {
                    emptySlots.shift().appendChild(panel);
                }
            });
        }
    } catch (e) {
        console.warn('Nie udało się załadować zapisanego układu:', e);
    }
}

function saveCurrentLayout() {
    try {
        const mapping = {};
        const slots = document.querySelectorAll('.panel-slot');
        slots.forEach(slot => {
            const panel = slot.querySelector('.app-panel');
            if (panel && slot.id) {
                mapping[slot.id] = panel.id;
            }
        });
        localStorage.setItem('benPanelsLayout', JSON.stringify(mapping));
    } catch (e) {
        console.warn('Błąd podczas zapisywania układu:', e);
    }
}

// Resetowanie układu z animacją FLIP dla wszystkich paneli
function resetLayout() {
    const panels = Array.from(document.querySelectorAll('.app-panel'));
    const rectsBefore = new Map();
    panels.forEach(p => rectsBefore.set(p, p.getBoundingClientRect()));

    // Przywróć domyślne sloty
    Object.keys(DEFAULT_LAYOUT).forEach(slotId => {
        const slot = document.getElementById(slotId);
        const panel = document.getElementById(DEFAULT_LAYOUT[slotId]);
        if (slot && panel) {
            slot.appendChild(panel);
        }
    });

    localStorage.removeItem('benPanelsLayout');

    // FLIP dla wszystkich
    panels.forEach(panel => {
        const rectBefore = rectsBefore.get(panel);
        const rectAfter = panel.getBoundingClientRect();
        if (!rectBefore) return;

        const dx = rectBefore.left - rectAfter.left;
        const dy = rectBefore.top - rectAfter.top;
        const sx = rectBefore.width / rectAfter.width;
        const sy = rectBefore.height / rectAfter.height;

        panel.style.transformOrigin = 'top left';
        panel.style.transition = 'none';
        panel.style.transform = `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`;

        void panel.offsetWidth;

        panel.style.transition = 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)';
        panel.style.transform = 'translate(0, 0) scale(1, 1)';

        setTimeout(() => {
            panel.style.transform = '';
            panel.style.transition = '';
            panel.style.transformOrigin = '';
        }, 460);
    });

    setTimeout(updateSliderLayout, 470);
}

// Inicjalizacja przeciągania myszką / dotykiem
initDragAndDrop();

function initDragAndDrop() {
    const panels = document.querySelectorAll('.app-panel');

    panels.forEach(panel => {
        panel.addEventListener('pointerdown', handlePointerDown);
    });
}

let dragState = null;

function handlePointerDown(e) {
    // Ignoruj kliknięcia w interaktywne elementy
    const interactive = e.target.closest(
        'button, .prev, .next, .top-controls, .thumbnail, .quote-refresh-btn, .treat-tag, .music-range, .playlist-item, .music-playlist, input, a'
    );
    if (interactive) return;

    // Tylko lewy przycisk myszy dla pointerType 'mouse'
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    // NA URZĄDZENIACH DOTYKOWYCH (telefony, tablety):
    // Przeciąganie rozpoczyna się WYŁĄCZNIE po dotknięciu ikony uchwytu .drag-handle!
    // Dotknięcie i przesunięcie palcem w dowolnym innym miejscu służy do naturalnego, płynnego przewijania strony (scroll).
    const isTouch = e.pointerType === 'touch';
    const isHandle = e.target.closest('.drag-handle');
    if (isTouch && !isHandle) {
        return;
    }

    const panel = e.currentTarget;
    const slot = panel.closest('.panel-slot');
    if (!slot) return;

    dragState = {
        panel,
        sourceSlot: slot,
        startX: e.clientX,
        startY: e.clientY,
        isDragging: false,
        isTouch,
        ghost: null,
        offsetX: 0,
        offsetY: 0
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
}

function handlePointerMove(e) {
    if (!dragState) return;

    // Sprawdź próg przesunięcia (5px dla myszy, 6px dla dotyku)
    if (!dragState.isDragging) {
        const threshold = dragState.isTouch ? 6 : 5;
        const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
        if (dist > threshold) {
            startDragging(e);
        } else {
            return;
        }
    }

    // Blokujemy domyślny scroll tylko podczas aktywnego przeciągania uchwytem
    if (e.cancelable) {
        e.preventDefault();
    }

    // Aktualizuj pozycję ghosta (z lekkim uniesieniem nad palec na telefonach)
    if (dragState.ghost) {
        const left = e.clientX - dragState.offsetX;
        const top = e.clientY - dragState.offsetY - (dragState.isTouch ? 25 : 0);
        dragState.ghost.style.setProperty('left', `${left}px`, 'important');
        dragState.ghost.style.setProperty('top', `${top}px`, 'important');
    }

    // Wykrywaj slot pod kursorem
    updateDropTargetHighlight(e);
}

function startDragging(e) {
    dragState.isDragging = true;
    const panel = dragState.panel;
    const rect = panel.getBoundingClientRect();

    dragState.offsetX = e.clientX - rect.left;
    dragState.offsetY = e.clientY - rect.top;

    // Delikatna wibracja haptyczna na telefonach przy podniesieniu karty
    if (dragState.isTouch && navigator.vibrate) {
        try { navigator.vibrate(25); } catch (_) {}
    }

    // Stwórz element-widmo (ghost)
    const ghost = panel.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.id = 'active-drag-ghost';
    // Usuń elementy audio oraz duplikaty ID wewnątrz ghosta, by nie zaburzać selektorów i dźwięku
    ghost.querySelectorAll('audio').forEach(el => el.remove());
    ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));

    // Wymuszenie kluczowych stylów gwarantujących brak wpływu na flex/grid
    ghost.style.setProperty('position', 'fixed', 'important');
    ghost.style.setProperty('margin', '0', 'important');
    ghost.style.setProperty('width', `${rect.width}px`, 'important');
    ghost.style.setProperty('height', `${rect.height}px`, 'important');
    ghost.style.setProperty('left', `${rect.left}px`, 'important');
    ghost.style.setProperty('top', `${rect.top}px`, 'important');
    ghost.style.setProperty('z-index', '999999', 'important');
    ghost.style.setProperty('pointer-events', 'none', 'important');

    const container = document.getElementById('dragGhostContainer') || document.body;
    container.appendChild(ghost);
    dragState.ghost = ghost;

    // Oznacz oryginalny panel jako placeholder
    panel.classList.add('is-dragged-placeholder');
    document.body.style.cursor = 'grabbing';
}

function updateDropTargetHighlight(e) {
    // Ponieważ ghost ma pointer-events: none !important, hit-testing od razu trafia w element pod spodem
    const elemBelow = document.elementFromPoint(e.clientX, e.clientY);
    const targetSlot = elemBelow ? elemBelow.closest('.panel-slot') : null;

    document.querySelectorAll('.panel-slot').forEach(slot => {
        if (slot === targetSlot && slot !== dragState.sourceSlot) {
            slot.classList.add('drop-target-active');
        } else {
            slot.classList.remove('drop-target-active');
        }
    });
}

function handlePointerUp(e) {
    if (!dragState) return;

    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerCancel);
    document.body.style.cursor = '';

    if (dragState.isDragging) {
        const elemBelow = document.elementFromPoint(e.clientX, e.clientY);
        const targetSlot = elemBelow ? elemBelow.closest('.panel-slot') : null;

        // Czy upuszczono na inny slot?
        if (targetSlot && targetSlot !== dragState.sourceSlot) {
            executeFlipSwap(dragState.panel, targetSlot, dragState.sourceSlot, dragState.ghost);
        } else {
            // Anulowano przeciąganie – powrót na oryginalne miejsce
            cancelDragReturn(dragState.panel, dragState.sourceSlot, dragState.ghost);
        }
    }

    // Wyczyść podświetlenia slotów
    document.querySelectorAll('.panel-slot').forEach(slot => {
        slot.classList.remove('drop-target-active');
    });

    dragState = null;
}

function handlePointerCancel() {
    if (!dragState) return;
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointercancel', handlePointerCancel);
    document.body.style.cursor = '';

    if (dragState.ghost) {
        dragState.ghost.remove();
    }
    if (dragState.panel) {
        dragState.panel.classList.remove('is-dragged-placeholder');
    }
    document.querySelectorAll('.panel-slot').forEach(slot => {
        slot.classList.remove('drop-target-active');
    });
    dragState = null;
}

// Anulowanie – powrót ghosta na oryginalne miejsce
function cancelDragReturn(panel, sourceSlot, ghost) {
    if (!ghost) {
        panel.classList.remove('is-dragged-placeholder');
        return;
    }

    const targetRect = panel.getBoundingClientRect();
    ghost.style.setProperty('transition', 'all 0.28s cubic-bezier(0.2, 0.9, 0.3, 1)', 'important');
    ghost.style.setProperty('left', `${targetRect.left}px`, 'important');
    ghost.style.setProperty('top', `${targetRect.top}px`, 'important');
    ghost.style.setProperty('transform', 'scale(1) rotate(0deg)', 'important');
    ghost.style.setProperty('opacity', '0.5', 'important');

    setTimeout(() => {
        ghost.remove();
        panel.classList.remove('is-dragged-placeholder');
    }, 280);
}

// GŁÓWNA ANIMACJA FLIP: Zamiana dwóch paneli miejscami i adaptacja wielkości
function executeFlipSwap(sourcePanel, targetSlot, sourceSlot, ghost) {
    const targetPanel = targetSlot.querySelector('.app-panel');
    if (!targetPanel) {
        if (ghost) ghost.remove();
        sourcePanel.classList.remove('is-dragged-placeholder');
        return;
    }

    // 1. FIRST: Zapisz pozycje początkowe obu paneli
    // Resetujemy rotację ghosta przed pobraniem pozycji, by wyliczyć czysty prostokąt
    if (ghost) {
        ghost.style.setProperty('transform', 'none', 'important');
    }
    const ghostRect = ghost ? ghost.getBoundingClientRect() : sourcePanel.getBoundingClientRect();
    const sourceRectBefore = ghostRect;
    const targetRectBefore = targetPanel.getBoundingClientRect();

    if (ghost) ghost.remove();
    sourcePanel.classList.remove('is-dragged-placeholder');

    // 2. LAST: Zamień elementy w strukturze DOM
    sourceSlot.appendChild(targetPanel);
    targetSlot.appendChild(sourcePanel);

    saveCurrentLayout();

    // 3. INVERT: Oblicz nowe pozycje i różnice transformacji
    const sourceRectAfter = sourcePanel.getBoundingClientRect();
    const targetRectAfter = targetPanel.getBoundingClientRect();

    const dxSource = sourceRectBefore.left - sourceRectAfter.left;
    const dySource = sourceRectBefore.top - sourceRectAfter.top;
    const sxSource = sourceRectBefore.width / sourceRectAfter.width;
    const sySource = sourceRectBefore.height / sourceRectAfter.height;

    const dxTarget = targetRectBefore.left - targetRectAfter.left;
    const dyTarget = targetRectBefore.top - targetRectAfter.top;
    const sxTarget = targetRectBefore.width / targetRectAfter.width;
    const syTarget = targetRectBefore.height / targetRectAfter.height;

    // Natychmiastowe ustawienie odwróconych pozycji bez animacji
    sourcePanel.style.transformOrigin = 'top left';
    targetPanel.style.transformOrigin = 'top left';
    sourcePanel.style.transition = 'none';
    targetPanel.style.transition = 'none';

    sourcePanel.style.transform = `translate(${dxSource}px, ${dySource}px) scale(${sxSource}, ${sySource})`;
    targetPanel.style.transform = `translate(${dxTarget}px, ${dyTarget}px) scale(${sxTarget}, ${syTarget})`;

    // Wymuś przeliczenie layoutu przez przeglądarkę
    void sourcePanel.offsetWidth;
    void targetPanel.offsetWidth;

    // 4. PLAY: Płynna animacja do docelowych wymiarów i pozycji
    const springAnim = 'transform 0.44s cubic-bezier(0.22, 1, 0.36, 1)';
    sourcePanel.style.transition = springAnim;
    targetPanel.style.transition = springAnim;

    sourcePanel.style.transform = 'translate(0px, 0px) scale(1, 1)';
    targetPanel.style.transform = 'translate(0px, 0px) scale(1, 1)';

    setTimeout(() => {
        sourcePanel.style.transform = '';
        sourcePanel.style.transition = '';
        sourcePanel.style.transformOrigin = '';
        targetPanel.style.transform = '';
        targetPanel.style.transition = '';
        targetPanel.style.transformOrigin = '';

        // Dopasuj zdjęcia w sliderze, jeśli brał udział w zamianie
        if (sourcePanel.id === 'panel-slider' || targetPanel.id === 'panel-slider') {
            updateSliderLayout();
        }
    }, 450);
}


// ========================================================
// 2. SKRYPT SLIDERA ZE ZDJĘCIAMI
// ========================================================
let slideIndex = 1;
let isPlaying = true;
let autoSlideTimer;
let progressTimer;
let progressWidth = 0;
const slideDuration = 5000;

generateThumbnails();
showSlides(slideIndex);
startAutoSlide();
initSliderTouchSwipe();

function generateThumbnails() {
    const slides = document.querySelectorAll(".slide img");
    const thumbsContainer = document.getElementById("thumbnailsContainer");
    if (!thumbsContainer) return;
    thumbsContainer.innerHTML = "";
    slides.forEach((img, index) => {
        const thumb = document.createElement("img");
        thumb.src = img.src;
        thumb.className = "thumbnail";
        thumb.onclick = (e) => {
            e.stopPropagation();
            currentSlide(index + 1);
        };
        thumbsContainer.appendChild(thumb);
    });
}

function showSlides(n) {
    let slides = document.getElementsByClassName("slide");
    let thumbs = document.getElementsByClassName("thumbnail");
    const track = document.getElementById("slidesTrack");
    if (!track || slides.length === 0) return;

    if (n > slides.length) { slideIndex = 1; }
    if (n < 1) { slideIndex = slides.length; }

    let movePercentage = (slideIndex - 1) * -100;
    track.style.transform = `translateX(${movePercentage}%)`;

    for (let i = 0; i < thumbs.length; i++) {
        thumbs[i].className = thumbs[i].className.replace(" active-thumb", "");
    }

    if (thumbs.length > 0 && thumbs[slideIndex - 1]) {
        thumbs[slideIndex - 1].className += " active-thumb";
        thumbs[slideIndex - 1].scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
    resetProgressBar();
}

function changeSlide(n) {
    showSlides(slideIndex += n);
    if (isPlaying) resetAutoSlide();
}

function currentSlide(n) {
    showSlides(slideIndex = n);
    if (isPlaying) resetAutoSlide();
}

function startAutoSlide() {
    if (!isPlaying) return;
    autoSlideTimer = setInterval(() => {
        slideIndex++;
        showSlides(slideIndex);
    }, slideDuration);
    startProgressBar();
}

function resetAutoSlide() {
    clearInterval(autoSlideTimer);
    if (isPlaying) startAutoSlide();
}

function startProgressBar() {
    clearInterval(progressTimer);
    progressWidth = 0;
    const progressBar = document.getElementById("progressBar");
    if (!progressBar) return;
    progressTimer = setInterval(() => {
        progressWidth += (50 / slideDuration) * 100;
        progressBar.style.width = progressWidth + "%";
        if (progressWidth >= 100) progressWidth = 0;
    }, 50);
}

function resetProgressBar() {
    clearInterval(progressTimer);
    const progressBar = document.getElementById("progressBar");
    if (progressBar) progressBar.style.width = "0%";
    if (isPlaying) startProgressBar();
}

function togglePlayPause() {
    const btn = document.getElementById("playPauseBtn");
    if (isPlaying) {
        isPlaying = false;
        clearInterval(autoSlideTimer);
        clearInterval(progressTimer);
        btn.innerHTML = "&#9658;";
    } else {
        isPlaying = true;
        btn.innerHTML = "&#10074;&#10074;";
        resetAutoSlide();
    }
}

function toggleFullscreen() {
    const slider = document.getElementById("panel-slider");
    if (!document.fullscreenElement) {
        if (slider.requestFullscreen) {
            slider.requestFullscreen();
        } else if (slider.webkitRequestFullscreen) {
            slider.webkitRequestFullscreen();
        }
    } else {
        if (document.exitFullscreen) {
            document.exitFullscreen();
        }
    }
}

function updateSliderLayout() {
    generateThumbnails();
    showSlides(slideIndex);
}

window.addEventListener('resize', () => {
    showSlides(slideIndex);
});

document.addEventListener('fullscreenchange', () => {
    setTimeout(updateSliderLayout, 50);
});

document.addEventListener('webkitfullscreenchange', () => {
    setTimeout(updateSliderLayout, 50);
});

// Obsługa gestów przesuwania (swipe) na telefonach
function initSliderTouchSwipe() {
    const wrapper = document.querySelector(".slides-wrapper");
    if (!wrapper) return;

    let touchStartX = 0;
    let touchStartY = 0;
    let isTracking = false;

    wrapper.addEventListener('touchstart', (e) => {
        if (e.target.closest('button, .top-controls')) return;
        if (e.touches.length === 1) {
            touchStartX = e.touches[0].clientX;
            touchStartY = e.touches[0].clientY;
            isTracking = true;
        }
    }, { passive: true });

    wrapper.addEventListener('touchend', (e) => {
        if (!isTracking || e.changedTouches.length !== 1) return;
        isTracking = false;
        const deltaX = e.changedTouches[0].clientX - touchStartX;
        const deltaY = e.changedTouches[0].clientY - touchStartY;

        // Jeśli gest jest wyraźnie poziomy (> 35px i większy niż pionowy)
        if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 35) {
            if (deltaX < 0) {
                changeSlide(1); // Swipe w lewo -> następne zdjęcie
            } else {
                changeSlide(-1); // Swipe w prawo -> poprzednie zdjęcie
            }
        }
    }, { passive: true });
}


// ========================================================
// 3. SKRYPT LICZNIKA WIEKU
// ========================================================
function calculateDogAge() {
    const birthDate = new Date('2022-08-15T00:00:00');
    const now = new Date();

    let years = now.getFullYear() - birthDate.getFullYear();
    let months = now.getMonth() - birthDate.getMonth();
    let days = now.getDate() - birthDate.getDate();
    let hours = now.getHours() - birthDate.getHours();
    let minutes = now.getMinutes() - birthDate.getMinutes();
    let seconds = now.getSeconds() - birthDate.getSeconds();

    if (seconds < 0) { seconds += 60; minutes--; }
    if (minutes < 0) { minutes += 60; hours--; }
    if (hours < 0) { hours += 24; days--; }
    if (days < 0) {
        const prevMonth = new Date(now.getFullYear(), now.getMonth(), 0);
        days += prevMonth.getDate();
        months--;
    }
    if (months < 0) { months += 12; years--; }

    const formatTime = (num) => num < 10 ? '0' + num : num;

    const elYears = document.getElementById('c-years');
    const elMonths = document.getElementById('c-months');
    const elDays = document.getElementById('c-days');
    const elHours = document.getElementById('c-hours');
    const elMinutes = document.getElementById('c-minutes');
    const elSeconds = document.getElementById('c-seconds');

    if (elYears) elYears.innerText = years;
    if (elMonths) elMonths.innerText = months;
    if (elDays) elDays.innerText = days;
    if (elHours) elHours.innerText = formatTime(hours);
    if (elMinutes) elMinutes.innerText = formatTime(minutes);
    if (elSeconds) elSeconds.innerText = formatTime(seconds);
}
calculateDogAge();
setInterval(calculateDogAge, 1000);


// ========================================================
// 4. SKRYPT CYTATU DNIA
// ========================================================
const benQuotes = [
    "Jeśli coś spadło na podłogę, to oficjalnie należy do mnie.",
    "Spacer nie jest opcją, to styl życia.",
    "Patrzę na ciebie nie dlatego, że cię kocham, tylko dlatego, że jesz.",
    "Moim ulubionym sportem jest spanie w poprzek łóżka.",
    "Ogon sam się nie pomerda. No, chyba że powiesz 'Idziemy?'.",
    "Dźwięk otwieranej lodówki to najpiękniejsza symfonia na świecie.",
    "Człowiek myśli, że to on mnie wyprowadza. Słodki, naiwny człowiek.",
    "Każda pora jest dobra na drzemkę. Szczególnie tuż po drzemce.",
    "Nie jestem głodny. Ale zjem, z szacunku do jedzenia.",
    "Koty są dziwne. Kto normalny załatwia się w domu do pudełka?",
    "Zasada trzech sekund nie istnieje. Pół sekundy i zjedzone.",
    "Jeśli nie chcesz, żebym to zjadł, to dlaczego leżało na stole?",
    "Kanapa to moje królestwo. Ty możesz zająć ten mały róg.",
    "Moja praca to szczekanie na kuriera. Robię to z powołania.",
    "Życie jest za krótkie. Zjedz pańskiego buta."
];

function setDailyQuote() {
    const today = new Date();
    const dateNum = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
    const quoteIndex = dateNum % benQuotes.length;
    const quoteEl = document.getElementById('benQuote');
    if (quoteEl) quoteEl.innerText = `"${benQuotes[quoteIndex]}"`;
}
setDailyQuote();

function getRandomQuote(event) {
    if (event) event.stopPropagation();
    const quoteEl = document.getElementById('benQuote');
    if (!quoteEl) return;

    let newIndex;
    do {
        newIndex = Math.floor(Math.random() * benQuotes.length);
    } while (benQuotes.length > 1 && `"${benQuotes[newIndex]}"` === quoteEl.innerText);

    quoteEl.style.opacity = '0';
    quoteEl.style.transform = 'translateY(6px)';
    setTimeout(() => {
        quoteEl.innerText = `"${benQuotes[newIndex]}"`;
        quoteEl.style.transition = 'all 0.3s ease';
        quoteEl.style.opacity = '1';
        quoteEl.style.transform = 'translateY(0)';
    }, 180);
}


// ========================================================
// 5. GLOBALNY LICZNIK PRZYSMAKÓW (CounterAPI)
// ========================================================
const COUNTER_API_BASE = 'https://api.counterapi.dev/v2/queeeks-team-5525/przysmakibena';

// Wyczyść stary lokalny licznik, który blokował synchronizację z serwerem
localStorage.removeItem('benTreatsCount');

let serverTreatCount = 0;
let pendingLocalIncrements = 0;
let isInitialLoaded = false;

const treatCountEl = document.getElementById('treatCount');
if (treatCountEl) {
    treatCountEl.innerText = '...';
}

// Pobierz aktualny globalny licznik z CounterAPI natychmiast
fetchGlobalTreatCount();

// Odświeżaj licznik co 6 sekund oraz za każdym razem, gdy użytkownik wraca do karty
setInterval(fetchGlobalTreatCount, 6000);
window.addEventListener('focus', fetchGlobalTreatCount);

async function fetchGlobalTreatCount() {
    try {
        const response = await fetch(`${COUNTER_API_BASE}?t=${Date.now()}`);
        if (!response.ok) return;
        const result = await response.json();
        if (result && result.data && typeof result.data.up_count === 'number') {
            serverTreatCount = result.data.up_count;
            isInitialLoaded = true;
            renderTreatCount();
        }
    } catch (err) {
        console.warn('Błąd podczas pobierania globalnego licznika z CounterAPI:', err);
    }
}

function renderTreatCount() {
    if (!treatCountEl) return;
    const total = isInitialLoaded ? (serverTreatCount + pendingLocalIncrements) : 0;
    treatCountEl.innerText = total.toLocaleString('pl-PL');
}

async function incrementGlobalTreat() {
    pendingLocalIncrements++;
    renderTreatCount();

    try {
        const response = await fetch(`${COUNTER_API_BASE}/up?t=${Date.now()}_${Math.random()}`);
        if (response.ok) {
            pendingLocalIncrements = Math.max(0, pendingLocalIncrements - 1);
            serverTreatCount++;
            renderTreatCount();
        } else {
            setTimeout(() => {
                pendingLocalIncrements = Math.max(0, pendingLocalIncrements - 1);
                renderTreatCount();
            }, 1000);
        }
    } catch (err) {
        console.warn('Błąd podczas wysyłania przysmaku do CounterAPI:', err);
        pendingLocalIncrements = Math.max(0, pendingLocalIncrements - 1);
        renderTreatCount();
    }
}

function giveTreat(event) {
    if (event) event.stopPropagation();
    incrementGlobalTreat();

    const treats = ['🦴', '🥩', '🥓', '🍗'];
    spawnFloatingTreats(event, treats, 6);
}

function giveSpecialTreat(event, emoji) {
    if (event) event.stopPropagation();
    incrementGlobalTreat();

    spawnFloatingTreats(event, [emoji], 7);
}

function spawnFloatingTreats(event, treatEmojis, count) {
    const section = document.getElementById('treatSection') || event.currentTarget;
    const rect = section.getBoundingClientRect();

    for (let i = 0; i < count; i++) {
        const treat = document.createElement('div');
        treat.className = 'floating-treat';
        treat.innerText = treatEmojis[Math.floor(Math.random() * treatEmojis.length)];

        const clickX = event.clientX ? (event.clientX - rect.left) : (rect.width / 2);
        const clickY = event.clientY ? (event.clientY - rect.top) : (rect.height / 2);

        treat.style.left = `${clickX}px`;
        treat.style.top = `${clickY}px`;

        const offsetX = (Math.random() - 0.5) * 260;
        const rotation = (Math.random() - 0.5) * 360;

        treat.style.setProperty('--offset-x', `${offsetX}px`);
        treat.style.setProperty('--rotation', `${rotation}deg`);

        section.appendChild(treat);
        setTimeout(() => { treat.remove(); }, 1200);
    }
}


// ========================================================
// 6. SKRYPT ODTWARZACZA MUZYKI (FOLDER "piosenki")
// ========================================================

/**
 * LISTA UTWORÓW W FOLDERZE "piosenki/":
 * Domyślna lista zawiera pliki 1.mp3 - 8.mp3 z folderu "piosenki/", dzięki czemu ładują się
 * natychmiast w każdej przeglądarce (Firefox, Chrome, Brave, Safari) zarówno z dysku (file://) jak i serwera.
 * Dodatkowo skrypt automatycznie sprawdza, czy w folderze pojawiły się kolejne pliki (9.mp3, 10.mp3...).
 */
const MANUAL_PLAYLIST = [
    { src: 'piosenki/1.mp3', title: 'Utwór 1 (1.mp3)' },
    { src: 'piosenki/2.mp3', title: 'Utwór 2 (2.mp3)' },
    { src: 'piosenki/3.mp3', title: 'Utwór 3 (3.mp3)' },
    { src: 'piosenki/4.mp3', title: 'Utwór 4 (4.mp3)' },
    { src: 'piosenki/5.mp3', title: 'Utwór 5 (5.mp3)' },
    { src: 'piosenki/6.mp3', title: 'Utwór 6 (6.mp3)' },
    { src: 'piosenki/7.mp3', title: 'Utwór 7 (7.mp3)' },
    { src: 'piosenki/8.mp3', title: 'Utwór 8 (8.mp3)' }
];

let musicTracks = [];
let currentTrackIndex = 0;
let isMusicPlaying = false;
let isMusicShuffle = false;
// Tryby powtarzania: 0 = wyłączone, 1 = powtarzaj całą playlistę, 2 = powtarzaj jeden utwór
let musicRepeatMode = 1;
let isSeekingMusic = false;
let lastVolumeBeforeMute = 0.8;

const audioPlayer = document.getElementById('benAudioPlayer');
const musicTitleEl = document.getElementById('musicTitle');
const musicSubtitleEl = document.getElementById('musicSubtitle');
const musicTrackCounterEl = document.getElementById('musicTrackCounter');
const musicSeekEl = document.getElementById('musicSeek');
const musicCurrentTimeEl = document.getElementById('musicCurrentTime');
const musicDurationEl = document.getElementById('musicDuration');
const musicPlayBtn = document.getElementById('musicPlayBtn');
const musicPlayIcon = document.getElementById('musicPlayIcon');
const musicShuffleBtn = document.getElementById('musicShuffleBtn');
const musicRepeatBtn = document.getElementById('musicRepeatBtn');
const repeatOneBadge = document.getElementById('repeatOneBadge');
const musicDisc = document.getElementById('musicDisc');
const musicEq = document.getElementById('musicEq');
const musicVolumeEl = document.getElementById('musicVolume');
const musicVolumeIcon = document.getElementById('musicVolumeIcon');
const musicPlaylistEl = document.getElementById('musicPlaylist');
const musicPlaylistCountEl = document.getElementById('musicPlaylistCount');
const musicFileInput = document.getElementById('musicFileInput');

initMusicPlayer();

async function initMusicPlayer() {
    if (!audioPlayer) return;

    // Przywróć zapisaną głośność
    const savedVol = parseFloat(localStorage.getItem('benMusicVolume'));
    const initialVol = !isNaN(savedVol) ? Math.min(1, Math.max(0, savedVol)) : 0.8;
    audioPlayer.volume = initialVol;
    if (musicVolumeEl) {
        musicVolumeEl.value = initialVol;
        updateRangeTrackFill(musicVolumeEl, initialVol * 100);
    }
    updateVolumeIcon(initialVol);

    // Ustaw domyślny wygląd przycisku powtarzania (domyślnie: cała playlista)
    updateRepeatButtonUI();

    const updateDurationDisplay = () => {
        if (musicDurationEl && audioPlayer.duration && isFinite(audioPlayer.duration)) {
            musicDurationEl.innerText = formatMusicTime(audioPlayer.duration);
        }
    };

    // Zdarzenia elementu <audio> (Firefox często aktualizuje czas trwania w durationchange / canplay)
    audioPlayer.addEventListener('loadedmetadata', updateDurationDisplay);
    audioPlayer.addEventListener('durationchange', updateDurationDisplay);
    audioPlayer.addEventListener('canplay', updateDurationDisplay);

    audioPlayer.addEventListener('timeupdate', () => {
        if (isSeekingMusic) return;
        const current = audioPlayer.currentTime || 0;
        const duration = audioPlayer.duration || 0;
        if (musicCurrentTimeEl) {
            musicCurrentTimeEl.innerText = formatMusicTime(current);
        }
        if (duration > 0 && isFinite(duration) && musicSeekEl) {
            const pct = (current / duration) * 100;
            musicSeekEl.value = pct;
            updateRangeTrackFill(musicSeekEl, pct);
        }
    });

    audioPlayer.addEventListener('play', () => {
        isMusicPlaying = true;
        updatePlayPauseUI();
    });

    audioPlayer.addEventListener('pause', () => {
        isMusicPlaying = false;
        updatePlayPauseUI();
    });

    audioPlayer.addEventListener('ended', () => {
        handleTrackEnded();
    });

    audioPlayer.addEventListener('error', () => {
        if (musicTracks.length === 0) return;
        console.warn('Nie udało się odtworzyć pliku:', audioPlayer.src);
        isMusicPlaying = false;
        updatePlayPauseUI();
    });

    // Obsługa paska przewijania (seek)
    if (musicSeekEl) {
        musicSeekEl.addEventListener('input', (e) => {
            isSeekingMusic = true;
            const pct = parseFloat(e.target.value) || 0;
            updateRangeTrackFill(musicSeekEl, pct);
            if (audioPlayer.duration && isFinite(audioPlayer.duration) && musicCurrentTimeEl) {
                musicCurrentTimeEl.innerText = formatMusicTime((pct / 100) * audioPlayer.duration);
            }
        });

        musicSeekEl.addEventListener('change', (e) => {
            const pct = parseFloat(e.target.value) || 0;
            if (audioPlayer.duration && isFinite(audioPlayer.duration)) {
                audioPlayer.currentTime = (pct / 100) * audioPlayer.duration;
            }
            isSeekingMusic = false;
        });
    }

    // Obsługa suwaka głośności
    if (musicVolumeEl) {
        musicVolumeEl.addEventListener('input', (e) => {
            const vol = parseFloat(e.target.value);
            audioPlayer.muted = false;
            audioPlayer.volume = vol;
            if (vol > 0) lastVolumeBeforeMute = vol;
            localStorage.setItem('benMusicVolume', vol);
            updateRangeTrackFill(musicVolumeEl, vol * 100);
            updateVolumeIcon(vol);
        });
    }

    // Obsługa ręcznego wczytania plików MP3 przez okno wyboru plików
    if (musicFileInput) {
        musicFileInput.addEventListener('change', handleManualFilesSelected);
    }

    // Automatyczne wykrywanie utworów z folderu "piosenki/"
    await discoverSongsFromPiosenkiFolder();
}

function cleanTrackTitle(filenameOrPath) {
    try {
        const decoded = decodeURIComponent(filenameOrPath);
        const base = decoded.split('/').pop().split('\\').pop();
        return base.replace(/\.(mp3|wav|ogg|m4a|flac)$/i, '').replace(/[_-]+/g, ' ').trim() || base;
    } catch (_) {
        return filenameOrPath;
    }
}

async function discoverSongsFromPiosenkiFolder() {
    const discovered = [];
    const seenSrc = new Set();

    const addTrack = (src, customTitle) => {
        const normalized = src.replace(/\\/g, '/');
        if (seenSrc.has(normalized)) return;
        seenSrc.add(normalized);
        discovered.push({
            src: normalized,
            title: customTitle || cleanTrackTitle(normalized)
        });
    };

    // 1. Dodaj utwory z MANUAL_PLAYLIST (natychmiastowy start w Firefox / Chrome / Brave)
    MANUAL_PLAYLIST.forEach(item => {
        if (typeof item === 'string') {
            addTrack(item.startsWith('piosenki/') ? item : `piosenki/${item}`);
        } else if (item && item.src) {
            addTrack(item.src, item.title);
        }
    });

    musicTracks = discovered;
    renderMusicPlaylist();

    if (musicTracks.length > 0) {
        loadMusicTrack(0, false);
    } else {
        setEmptyMusicState();
    }

    // 2. W tle sprawdź, czy na serwerze HTTP lub w folderze są dodatkowe pliki (np. 9.mp3, 10.mp3...)
    let addedExtra = false;
    if (window.location.protocol.startsWith('http')) {
        try {
            const res = await fetch('piosenki/');
            if (res.ok) {
                const html = await res.text();
                const parser = new DOMParser();
                const doc = parser.parseFromString(html, 'text/html');
                const links = Array.from(doc.querySelectorAll('a'));
                links.forEach(a => {
                    const href = a.getAttribute('href') || '';
                    if (/\.(mp3|wav|ogg|m4a)$/i.test(href)) {
                        let cleanHref = href.split('?')[0];
                        const countBefore = discovered.length;
                        if (cleanHref.startsWith('/')) {
                            const fileName = cleanHref.split('/').pop();
                            addTrack(`piosenki/${fileName}`);
                        } else if (cleanHref.startsWith('piosenki/')) {
                            addTrack(cleanHref);
                        } else {
                            addTrack(`piosenki/${cleanHref.replace(/^\.\//, '')}`);
                        }
                        if (discovered.length > countBefore) addedExtra = true;
                    }
                });
            }
        } catch (_) {}
    }

    // Sekwencyjnie sprawdź, czy użytkownik dodał kolejne ponumerowane pliki (od 9.mp3 w górę)
    for (let i = discovered.length + 1; i <= 30; i++) {
        const candidate = `piosenki/${i}.mp3`;
        if (seenSrc.has(candidate)) continue;
        const exists = await checkAudioFileExists(candidate);
        if (exists) {
            addTrack(candidate, `Utwór ${i} (${i}.mp3)`);
            addedExtra = true;
        } else {
            break;
        }
    }

    if (addedExtra) {
        musicTracks = discovered;
        renderMusicPlaylist();
        if (musicTrackCounterEl) {
            musicTrackCounterEl.innerText = `${currentTrackIndex + 1} / ${musicTracks.length}`;
        }
    }
}

function checkAudioFileExists(src) {
    return new Promise(resolve => {
        const tempAudio = new Audio();
        let settled = false;

        const finish = (exists) => {
            if (settled) return;
            settled = true;
            tempAudio.src = '';
            resolve(exists);
        };

        const timer = setTimeout(() => finish(false), 2500);

        tempAudio.addEventListener('loadedmetadata', () => {
            clearTimeout(timer);
            finish(true);
        }, { once: true });

        tempAudio.addEventListener('canplay', () => {
            clearTimeout(timer);
            finish(true);
        }, { once: true });

        tempAudio.addEventListener('error', () => {
            clearTimeout(timer);
            finish(false);
        }, { once: true });

        tempAudio.preload = 'metadata';
        tempAudio.src = src;
        try { tempAudio.load(); } catch (_) {}
    });
}

function setEmptyMusicState() {
    if (musicTitleEl) musicTitleEl.innerText = 'Brak utworów w folderze piosenki/';
    if (musicSubtitleEl) musicSubtitleEl.innerText = 'Wrzuć pliki (np. 1.mp3, 2.mp3) lub kliknij "Wczytaj MP3"';
    if (musicTrackCounterEl) musicTrackCounterEl.innerText = '0 / 0';
    if (musicCurrentTimeEl) musicCurrentTimeEl.innerText = '0:00';
    if (musicDurationEl) musicDurationEl.innerText = '0:00';
    if (musicSeekEl) {
        musicSeekEl.value = 0;
        updateRangeTrackFill(musicSeekEl, 0);
    }
}

function loadMusicTrack(index, autoplay = false) {
    if (musicTracks.length === 0) {
        setEmptyMusicState();
        return;
    }

    if (index < 0) index = musicTracks.length - 1;
    if (index >= musicTracks.length) index = 0;

    currentTrackIndex = index;
    const track = musicTracks[currentTrackIndex];

    audioPlayer.src = track.src;

    if (musicTitleEl) musicTitleEl.innerText = track.title;
    if (musicSubtitleEl) musicSubtitleEl.innerText = track.isBlob ? 'Wczytano z dysku (MP3)' : `Plik: ${track.src}`;
    if (musicTrackCounterEl) musicTrackCounterEl.innerText = `${currentTrackIndex + 1} / ${musicTracks.length}`;
    if (musicCurrentTimeEl) musicCurrentTimeEl.innerText = '0:00';
    if (musicDurationEl) musicDurationEl.innerText = '0:00';
    if (musicSeekEl) {
        musicSeekEl.value = 0;
        updateRangeTrackFill(musicSeekEl, 0);
    }

    highlightActivePlaylistItem();

    if (autoplay) {
        const playPromise = audioPlayer.play();
        if (playPromise !== undefined) {
            playPromise.catch(err => {
                console.warn('Odtwarzanie wymaga interakcji użytkownika:', err);
                isMusicPlaying = false;
                updatePlayPauseUI();
            });
        }
    } else {
        try { audioPlayer.load(); } catch (_) {}
        updatePlayPauseUI();
    }
}

function toggleMusicPlay(event) {
    if (event) event.stopPropagation();

    if (musicTracks.length === 0) {
        triggerMusicFilePicker(event);
        return;
    }

    if (!audioPlayer.getAttribute('src')) {
        loadMusicTrack(currentTrackIndex, true);
        return;
    }

    if (audioPlayer.paused) {
        const playPromise = audioPlayer.play();
        if (playPromise !== undefined) {
            playPromise.catch(err => {
                console.warn('Nie udało się uruchomić odtwarzania:', err);
            });
        }
    } else {
        audioPlayer.pause();
    }
}

function prevMusicTrack(event) {
    if (event) event.stopPropagation();
    if (musicTracks.length === 0) return;

    // Jeśli utwór gra dłużej niż 3 sekundy, cofnij na początek utworu
    if (audioPlayer.currentTime > 3) {
        audioPlayer.currentTime = 0;
        return;
    }

    let nextIdx;
    if (isMusicShuffle && musicTracks.length > 1) {
        nextIdx = getRandomTrackIndex();
    } else {
        nextIdx = (currentTrackIndex - 1 + musicTracks.length) % musicTracks.length;
    }
    loadMusicTrack(nextIdx, true);
}

function nextMusicTrack(event) {
    if (event) event.stopPropagation();
    if (musicTracks.length === 0) return;

    let nextIdx;
    if (isMusicShuffle && musicTracks.length > 1) {
        nextIdx = getRandomTrackIndex();
    } else {
        nextIdx = (currentTrackIndex + 1) % musicTracks.length;
    }
    loadMusicTrack(nextIdx, true);
}

function handleTrackEnded() {
    if (musicTracks.length === 0) return;

    if (musicRepeatMode === 2) {
        // Powtarzaj jeden utwór
        audioPlayer.currentTime = 0;
        audioPlayer.play().catch(() => {});
        return;
    }

    if (isMusicShuffle && musicTracks.length > 1) {
        loadMusicTrack(getRandomTrackIndex(), true);
        return;
    }

    const isLast = currentTrackIndex === musicTracks.length - 1;
    if (isLast && musicRepeatMode === 0) {
        // Koniec playlisty bez zapętlenia
        isMusicPlaying = false;
        updatePlayPauseUI();
        audioPlayer.currentTime = 0;
    } else {
        loadMusicTrack((currentTrackIndex + 1) % musicTracks.length, true);
    }
}

function getRandomTrackIndex() {
    if (musicTracks.length <= 1) return 0;
    let idx;
    do {
        idx = Math.floor(Math.random() * musicTracks.length);
    } while (idx === currentTrackIndex);
    return idx;
}

function toggleMusicShuffle(event) {
    if (event) event.stopPropagation();
    isMusicShuffle = !isMusicShuffle;
    if (musicShuffleBtn) {
        musicShuffleBtn.classList.toggle('active', isMusicShuffle);
    }
}

function toggleMusicRepeat(event) {
    if (event) event.stopPropagation();
    musicRepeatMode = (musicRepeatMode + 1) % 3;
    updateRepeatButtonUI();
}

function updateRepeatButtonUI() {
    if (!musicRepeatBtn || !repeatOneBadge) return;
    if (musicRepeatMode === 0) {
        musicRepeatBtn.classList.remove('active');
        repeatOneBadge.classList.remove('show');
        musicRepeatBtn.title = 'Powtarzanie: wyłączone';
    } else if (musicRepeatMode === 1) {
        musicRepeatBtn.classList.add('active');
        repeatOneBadge.classList.remove('show');
        musicRepeatBtn.title = 'Powtarzanie: cała playlista';
    } else {
        musicRepeatBtn.classList.add('active');
        repeatOneBadge.classList.add('show');
        musicRepeatBtn.title = 'Powtarzanie: jeden utwór';
    }
}

function toggleMusicMute(event) {
    if (event) event.stopPropagation();
    if (!audioPlayer) return;

    if (audioPlayer.muted || audioPlayer.volume === 0) {
        audioPlayer.muted = false;
        const restored = lastVolumeBeforeMute > 0 ? lastVolumeBeforeMute : 0.8;
        audioPlayer.volume = restored;
        if (musicVolumeEl) {
            musicVolumeEl.value = restored;
            updateRangeTrackFill(musicVolumeEl, restored * 100);
        }
        updateVolumeIcon(restored);
    } else {
        lastVolumeBeforeMute = audioPlayer.volume;
        audioPlayer.muted = true;
        if (musicVolumeEl) {
            musicVolumeEl.value = 0;
            updateRangeTrackFill(musicVolumeEl, 0);
        }
        updateVolumeIcon(0);
    }
}

function updateVolumeIcon(vol) {
    if (!musicVolumeIcon) return;
    if (audioPlayer.muted || vol === 0) {
        musicVolumeIcon.innerHTML = '<path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/>';
    } else if (vol < 0.5) {
        musicVolumeIcon.innerHTML = '<path d="M18.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/>';
    } else {
        musicVolumeIcon.innerHTML = '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>';
    }
}

function updatePlayPauseUI() {
    if (musicPlayIcon) {
        if (isMusicPlaying) {
            musicPlayIcon.innerHTML = '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>';
        } else {
            musicPlayIcon.innerHTML = '<path d="M8 5v14l11-7z"/>';
        }
    }
    if (musicDisc) {
        musicDisc.classList.toggle('playing', isMusicPlaying);
    }
    if (musicEq) {
        musicEq.classList.toggle('playing', isMusicPlaying);
    }
}

function updateRangeTrackFill(rangeEl, pct) {
    if (!rangeEl) return;
    const clamped = Math.min(100, Math.max(0, pct));
    rangeEl.style.background = `linear-gradient(to right, #f1c40f ${clamped}%, rgba(255, 255, 255, 0.14) ${clamped}%)`;
}

function formatMusicTime(sec) {
    if (!sec || isNaN(sec) || !isFinite(sec)) return '0:00';
    const totalSec = Math.floor(sec);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s < 10 ? '0' + s : s}`;
}

function triggerMusicFilePicker(event) {
    if (event) event.stopPropagation();
    if (musicFileInput) {
        musicFileInput.click();
    }
}

function handleManualFilesSelected(event) {
    const files = Array.from(event.target.files || []);
    if (files.length === 0) return;

    const wasEmpty = musicTracks.length === 0;

    files.forEach(file => {
        const blobUrl = URL.createObjectURL(file);
        musicTracks.push({
            src: blobUrl,
            title: cleanTrackTitle(file.name),
            isBlob: true
        });
    });

    renderMusicPlaylist();

    if (wasEmpty && musicTracks.length > 0) {
        loadMusicTrack(0, true);
    } else if (musicTrackCounterEl) {
        musicTrackCounterEl.innerText = `${currentTrackIndex + 1} / ${musicTracks.length}`;
    }

    event.target.value = '';
}

function renderMusicPlaylist() {
    if (!musicPlaylistEl) return;
    musicPlaylistEl.innerHTML = '';

    if (musicPlaylistCountEl) {
        const count = musicTracks.length;
        musicPlaylistCountEl.innerText = `${count} ${count === 1 ? 'utwór' : (count >= 2 && count <= 4 ? 'utwory' : 'utworów')}`;
    }

    if (musicTracks.length === 0) {
        const emptyDiv = document.createElement('div');
        emptyDiv.className = 'playlist-empty';
        emptyDiv.innerHTML = 'Folder <strong>piosenki/</strong> jest obecnie pusty.<br>Wrzuć do niego pliki MP3 (np. <code>1.mp3</code>, <code>2.mp3</code>) lub użyj przycisku <strong>📂 Wczytaj MP3</strong>.';
        musicPlaylistEl.appendChild(emptyDiv);
        return;
    }

    musicTracks.forEach((track, idx) => {
        const item = document.createElement('div');
        item.className = `playlist-item${idx === currentTrackIndex ? ' active' : ''}`;
        item.onclick = (e) => {
            e.stopPropagation();
            loadMusicTrack(idx, true);
        };

        const indexSpan = document.createElement('span');
        indexSpan.className = 'playlist-item-index';
        indexSpan.innerText = `${idx + 1}.`;

        const titleSpan = document.createElement('span');
        titleSpan.className = 'playlist-item-title';
        titleSpan.innerText = track.title;

        item.appendChild(indexSpan);
        item.appendChild(titleSpan);
        musicPlaylistEl.appendChild(item);
    });
}

function highlightActivePlaylistItem() {
    if (!musicPlaylistEl) return;
    const items = musicPlaylistEl.querySelectorAll('.playlist-item');
    items.forEach((item, idx) => {
        item.classList.toggle('active', idx === currentTrackIndex);
        if (idx === currentTrackIndex) {
            item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    });
}
