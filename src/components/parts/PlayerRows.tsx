"use client";

import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ChevronRight, GripVertical } from "lucide-react";
import { moveItem } from "@/lib/reorderList";
import { Avatar } from "./Avatar";
import type { PickableFace } from "./PersonFace";

/** `ds.player_rows`: a game's players in the order they sit. Drag the grip to move one, tap a name to open it, where there is anything to change: that one has the arrow. */
export function PlayerRows({ players, onOrder, onOpen }: { players: PickableFace[]; onOrder: (ids: string[]) => void; onOpen: (id: string) => (() => void) | undefined }) {
  const ids = players.map((p) => p.id);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && over.id !== active.id) onOrder(moveItem(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };
  return (
    <DndContext id="players" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul>{players.map((p) => <PlayerRow key={p.id} player={p} onOpen={onOpen(p.id)} />)}</ul>
      </SortableContext>
    </DndContext>
  );
}

function PlayerRow({ player, onOpen }: { player: PickableFace; onOpen?: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, isDragging } = useSortable({ id: player.id, animateLayoutChanges: () => false });
  const who = "flex min-w-0 flex-1 items-center gap-2.5 pr-3 text-left";
  const name = <><Avatar {...player} /><span className="truncate type-row-title">{player.name}</span></>;
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform) }} className={`flex min-h-[50px] items-stretch border-b border-page bg-card ${isDragging ? "relative z-10 shadow-[0_0_0_2px_var(--color-pen-text)]" : ""}`}>
      <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} aria-label={`Move ${player.name}`} className="flex w-10 shrink-0 cursor-grab touch-none items-center justify-center text-quiet [-webkit-tap-highlight-color:transparent]">
        <GripVertical aria-hidden="true" size={18} />
      </button>
      {onOpen ? <button type="button" onClick={onOpen} className={`cursor-pointer ${who}`}>{name}<ChevronRight aria-hidden="true" size={18} className="ml-auto shrink-0 text-quiet" /></button> : <span className={who}>{name}</span>}
    </li>
  );
}
