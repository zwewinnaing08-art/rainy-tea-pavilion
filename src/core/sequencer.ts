/** Lightweight Sequence/Cue timeline inspired by susuki's cutscene system. */
export interface SequenceCue {
  at: number;
  id: string;
}

export class CutsceneSequencer {
  active = false;
  elapsed = 0;
  duration = 12;
  private cues: SequenceCue[] = [];
  private fired = new Set<string>();
  private onCue: ((id: string) => void) | null = null;
  private onDone: (() => void) | null = null;

  start(
    duration: number,
    cues: SequenceCue[],
    onCue: (id: string) => void,
    onDone: () => void
  ): void {
    this.active = true;
    this.elapsed = 0;
    this.duration = duration;
    this.cues = [...cues].sort((a, b) => a.at - b.at);
    this.fired.clear();
    this.onCue = onCue;
    this.onDone = onDone;
  }

  update(dt: number): void {
    if (!this.active) return;
    this.elapsed += dt;
    for (const cue of this.cues) {
      if (this.elapsed >= cue.at && !this.fired.has(cue.id)) {
        this.fired.add(cue.id);
        this.onCue?.(cue.id);
      }
    }
    if (this.elapsed >= this.duration) {
      this.active = false;
      this.onDone?.();
    }
  }

  stop(): void {
    this.active = false;
  }
}
