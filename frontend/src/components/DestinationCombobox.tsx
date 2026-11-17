
"use client";

import { useState } from "react";
import {
  Combobox,
  ComboboxInput,
  ComboboxOption,
  ComboboxOptions,
  ComboboxButton,
} from "@headlessui/react";

import type { Destination } from "@/lib/api";

interface DestinationComboboxProps {
  destinations: Destination[];
  selectedDestinations: Destination[];
  onSelect: (destination: Destination) => void;
  onSearchChange: (search: string) => void;
  disabled?: boolean;
}

export default function DestinationCombobox({
  destinations,
  selectedDestinations,
  onSelect,
  onSearchChange,
  disabled = false,
}: DestinationComboboxProps) {
  const [query, setQuery] = useState("");

  function handleSearchChange(value: string) {
    setQuery(value);
    onSearchChange(value);
  }

  const availableDestinations = destinations.filter(
    (destination) =>
      !selectedDestinations.some(
        (selected) => selected.id === destination.id
      )
  );

  return (
    <Combobox
      value={null}
      onChange={(destination: Destination | null) => {
        if (!destination) return;

        onSelect(destination);
        handleSearchChange("");
      }}
      disabled={disabled}
    >
      <div className="relative">
        <div className="flex items-center rounded-lg border">
          <ComboboxInput
            aria-label="도시 검색"
            displayValue={() => query}
            onChange={(event) =>
              handleSearchChange(event.target.value)
            }
            placeholder="도시 검색 또는 선택"
            className="w-full p-3 outline-none"
          />

          <ComboboxButton className="px-3 text-gray-500">
            ▾
          </ComboboxButton>
        </div>

        <ComboboxOptions
          anchor="bottom"
          className="z-20 mt-1 max-h-60 w-[var(--input-width)] overflow-y-auto rounded-lg border bg-white shadow-lg [--anchor-gap:4px]"
        >
          {availableDestinations.length === 0 ? (
            <div className="p-3 text-sm text-gray-500">
              선택 가능한 도시가 없습니다.
            </div>
          ) : (
            availableDestinations.map((destination) => (
              <ComboboxOption
                key={destination.id}
                value={destination}
                className="cursor-pointer p-3 data-focus:bg-gray-100"
              >
                {destination.name_ko}
              </ComboboxOption>
            ))
          )}
        </ComboboxOptions>
      </div>
    </Combobox>
  );
}
