import { create } from 'zustand'

// View-only UI state shared across routes (kept apart from the event-stream
// store so opening a sheet never touches the live data slices).
export const useUI = create((set) => ({
  intakeOpen: false,
  paletteOpen: false,
  openIntake: () => set({ intakeOpen: true, paletteOpen: false }),
  closeIntake: () => set({ intakeOpen: false }),
  setPalette: (paletteOpen) => set({ paletteOpen }),
}))
