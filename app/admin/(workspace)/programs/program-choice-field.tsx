'use client';

import { useState } from 'react';

type ProgramChoiceFieldProps = {
    label: string;
    name: string;
    options: string[];
    placeholder: string;
    customPlaceholder: string;
};

export function ProgramChoiceField({
    label,
    name,
    options,
    placeholder,
    customPlaceholder
}: ProgramChoiceFieldProps) {
    const [selection, setSelection] = useState('');
    const isOther = selection === '__other__';

    return (
        <label className="block text-sm font-semibold text-slate-700">
            {label}
            <select
                value={selection}
                onChange={(event) => setSelection(event.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-normal"
                aria-label={label}
            >
                <option value="" disabled>{placeholder}</option>
                {options.map((option) => (
                    <option key={option} value={option}>{option}</option>
                ))}
                <option value="__other__">Others — enter a custom {label.toLowerCase()}</option>
            </select>
            {isOther ? (
                <input
                    key="custom"
                    name={name}
                    required
                    minLength={name === 'title' ? 3 : 2}
                    maxLength={name === 'title' ? 120 : 80}
                    autoFocus
                    className="mt-2 w-full rounded-xl border border-blue-300 px-3 py-2.5 font-normal"
                    placeholder={customPlaceholder}
                    aria-label={`Custom ${label.toLowerCase()}`}
                />
            ) : (
                <input type="hidden" name={name} value={selection} />
            )}
            {isOther ? <span className="mt-1 block text-xs font-normal text-slate-500">Enter the {label.toLowerCase()} you want to use.</span> : null}
        </label>
    );
}
