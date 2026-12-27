"use client";

import { Clock, Plus } from "lucide-react";
import { useState } from "react";
import { AddAll } from "@/components/add-all";
import { DishPhoto } from "@/components/dish-photo";
import { Spice, VegMark, type VegType } from "@/components/veg-mark";
import { Button } from "@/components/ui/button";
import { rupees } from "@/lib/cart";

export type FoundDish = { id: string; name: string; price: number; restaurant: string; eta_min: number; veg_type?: VegType; spice_level?: number };

type RowProps = {
  dishes: FoundDish[];
  label: string;
  /** Answers Genie's question with the dish at this place. Without it, a dish goes straight into the cart. */
  onChoose?: (index: number) => void;
  avoiding?: string[];
  disabled?: boolean;
};

/** Dishes that Genie found, side by side. Scrolls with a finger, a trackpad or the arrow keys. */
export function DishRow({ dishes, label, onChoose, avoiding, disabled }: RowProps) {
  const [chosen, setChosen] = useState<number>();
  return (
    // It can be focused so that the arrow keys scroll it.
    <ul aria-label={label} tabIndex={0} data-stays={onChoose ? undefined : ""} className="row-scroll -mx-4 scroll-px-4 gap-4 rounded-lg px-4 py-2 sm:mx-0 sm:scroll-px-0 sm:px-0">
      {dishes.map((dish, index) => (
        <li key={dish.id} style={{ "--i": index }} className="stagger flex w-48 shrink-0 snap-start flex-col overflow-hidden rounded-lg border bg-card shadow-1">
          <DishPhoto name={dish.name} sizes="192px" className="h-32 w-full rounded-none" />
          <div className="flex flex-1 flex-col gap-2 p-3">
            <div className="flex-1">
              <h2 className="type-h4 leading-5">{dish.name}</h2>
              <p className="type-small mt-1 text-muted-foreground">{dish.restaurant}</p>
            </div>
            <p className="type-caption flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground">
              {dish.veg_type && <VegMark type={dish.veg_type} withName />}
              {dish.spice_level !== undefined && <Spice level={dish.spice_level} />}
              <span className="flex items-center gap-1">
                <Clock aria-hidden="true" className="size-4" /> {dish.eta_min} min
              </span>
            </p>
            <div className="flex items-center justify-between gap-2">
              <span className="type-figure text-lg">{rupees(dish.price)}</span>
              {onChoose ? (
                <Button
                  size="sm"
                  className="h-11"
                  aria-label={`Choose ${dish.name} from ${dish.restaurant}`}
                  loading={chosen === index && disabled}
                  disabled={disabled}
                  onClick={() => {
                    setChosen(index);
                    onChoose(index);
                  }}
                >
                  Choose
                </Button>
              ) : (
                <AddAll
                  lines={[{ dish_id: dish.id, name: dish.name, quantity: 1 }]}
                  avoiding={avoiding}
                  quiet
                  aria-label={`Add ${dish.name} from ${dish.restaurant}`}
                  label={
                    <>
                      <Plus aria-hidden="true" /> Add
                    </>
                  }
                />
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
