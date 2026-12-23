'use client';

import { useEffect, useRef } from 'react';
import { driver } from 'driver.js';
import 'driver.js/dist/driver.css';

export const TUTORIAL_STORAGE_KEY = 'octagon-laser-tutorial-seen';

export function hasSeenTutorial(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(TUTORIAL_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markTutorialSeen(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TUTORIAL_STORAGE_KEY, 'true');
  } catch {
    // Ignore storage quota / private mode errors
  }
}

interface TutorialTourProps {
  active: boolean;
  onComplete: () => void;
}

/**
 * First-time interactive tutorial powered by driver.js.
 * Pauses match start until the player clicks through or skips ("Omitir"),
 * and persists completion in localStorage so it only appears once.
 */
export function TutorialTour({ active, onComplete }: TutorialTourProps) {
  const startedRef = useRef(false);

  useEffect(() => {
    if (!active || startedRef.current) return;
    startedRef.current = true;

    const finishTour = () => {
      markTutorialSeen();
      onComplete();
    };

    const tour = driver({
      showProgress: true,
      progressText: 'Paso {{current}} de {{total}}',
      allowClose: true,
      overlayOpacity: 0.65,
      popoverClass: 'octagon-driver-popover',
      nextBtnText: 'Siguiente →',
      prevBtnText: '← Anterior',
      doneBtnText: '¡A jugar!',
      showButtons: ['next', 'previous', 'close'],
      onPopoverRender: (popover) => {
        // Add a dedicated visible "Omitir" button in the footer
        const skipBtn = document.createElement('button');
        skipBtn.type = 'button';
        skipBtn.innerText = 'Omitir';
        skipBtn.className = 'octagon-driver-skip-btn';
        skipBtn.addEventListener('click', () => {
          tour.destroy();
        });
        popover.footerButtons.prepend(skipBtn);
      },
      onDestroyed: () => {
        finishTour();
      },
      steps: [
        {
          popover: {
            title: '¡Bienvenido a OCTAGON LASER!',
            description:
              'Un duelo táctico 3D por rondas. Antes de arrancar tu primera partida, te mostramos en 4 pasos rápidos cómo sobrevivir.',
            align: 'center',
          },
        },
        {
          element: '#hud-phase',
          popover: {
            title: '1. Fases VISIBLE → OCULTO → REVELACIÓN',
            description:
              'En VISIBLE (4 s) ves a todos los rivales y sus láseres. En OCULTO (7 s) desaparecen y solo queda un fantasma tenue de su última posición.',
            side: 'bottom',
            align: 'center',
          },
        },
        {
          element: '#hud-controls-move',
          popover: {
            title: '2. Movete y apuntá a ciegas',
            description:
              'En celular usá el joystick izquierdo y arrastrá el dedo para apuntar. En PC movete con WASD / flechas y apuntá con el mouse.',
            side: 'top',
            align: 'start',
          },
        },
        {
          element: '#hud-controls-fire',
          popover: {
            title: '3. Fijá tu disparo',
            description:
              'Tocá DISPARAR (o Click / Espacio) durante la fase OCULTO para bloquear tu posición y ángulo. Cuando todos disparan o termina el tiempo, comienza la REVELACIÓN.',
            side: 'top',
            align: 'end',
          },
        },
        {
          element: '#hud-round-info',
          popover: {
            title: '4. ¡El piso se derrumba!',
            description:
              'En cada nueva ronda se desprenden los anillos exteriores de la arena. Gana el último jugador en pie.',
            side: 'bottom',
            align: 'start',
          },
        },
      ],
    });

    // Small delay so HUD elements are mounted before driver highlights them
    const timer = setTimeout(() => {
      tour.drive();
    }, 350);

    return () => {
      clearTimeout(timer);
      if (tour.isActive()) {
        tour.destroy();
      }
    };
  }, [active, onComplete]);

  return null;
}
