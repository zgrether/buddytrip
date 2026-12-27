"use client";

import { closestCenter, DndContext, KeyboardSensor, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { rectSwappingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ReactNode } from "react";
import { PLAYERS_WORD } from "@/lib/vocabulary";
import { SheetNames } from "./SheetNames";

/** `ds.sheet_preview`: the top of the sheet about to start, with the names in the order they'll sit. Two trade places. */
export function SheetPreview({ names, onSwap }: { names: { id: string; name: string }[]; onSwap: (a: string, b: string) => void }) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // Held, so a finger can still scroll the page from here.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && over.id !== active.id) onSwap(String(active.id), String(over.id));
  };
  const grid = { gridTemplateColumns: `44px repeat(${Math.max(names.length, 1)}, minmax(48px, 1fr))` };
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-xl border-[1.5px] border-line bg-card" data-testid="sheet-preview">
        <div className="min-w-fit">
          <div className="grid min-h-12 border-b-2 border-ink" style={grid}>
            <span />
            <DndContext id="sheet-preview" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={names.map((n) => n.id)} strategy={rectSwappingStrategy}>
                <SheetNames names={names} cell={(id, label) => <Movable key={id} id={id}>{label}</Movable>} />
              </SortableContext>
            </DndContext>
          </div>
          {[1, 2].map((r) => (
            <div key={r} className={`flex h-10 items-center type-meta text-quiet ${r === 1 ? "border-b border-page" : "opacity-45"}`}>
              <span className="w-11 text-center">{r}</span>
            </div>
          ))}
        </div>
      </div>
      {names.length > 1 && <p className="text-center type-sub text-quiet">{PLAYERS_WORD.hold}</p>}
    </div>
  );
}

function Movable({ id, children }: { id: string; children: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useSortable({ id, animateLayoutChanges: () => false });
  return (
    <span
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={`flex min-w-0 cursor-grab touch-manipulation items-center justify-center rounded-lg px-0.5 select-none [-webkit-touch-callout:none] ${isDragging ? "z-10 bg-chosen shadow-[inset_0_0_0_2px_var(--color-pen-text)]" : ""}`}
      style={{ transform: CSS.Translate.toString(transform) }}
    >
      {children}
    </span>
  );
}
