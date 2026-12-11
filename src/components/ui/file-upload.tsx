"use client";

import * as React from "react";
import { FileIcon, UploadIcon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type FileUploadItem = {
  id: string;
  file: File;
  error?: string;
  previewUrl?: string;
};

export type FileUploadProps = {
  className?: string;
  accept?: string;
  multiple?: boolean;
  maxSize?: number;
  disabled?: boolean;
  value?: FileUploadItem[];
  defaultValue?: FileUploadItem[];
  onValueChange?: (items: FileUploadItem[]) => void;
  id?: string;
  label?: string;
  description?: string;
};

const digits = (value: string | number) => String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${digits(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${digits((bytes / 1024).toFixed(1))} کیلوبایت`;
  return `${digits((bytes / (1024 * 1024)).toFixed(1))} مگابایت`;
}

export function FileUpload({
  className,
  accept,
  multiple = false,
  maxSize = 5 * 1024 * 1024,
  disabled,
  value,
  defaultValue,
  onValueChange,
  id = "file-upload",
  label = "فایل را این‌جا رها کنید یا انتخاب کنید",
  description,
}: FileUploadProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [internal, setInternal] = React.useState<FileUploadItem[]>(defaultValue ?? []);
  const [dragging, setDragging] = React.useState(false);
  const items = value ?? internal;
  const itemsRef = React.useRef(items);
  itemsRef.current = items;

  React.useEffect(() => () => {
    for (const item of itemsRef.current) if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  }, []);

  function commit(next: FileUploadItem[]) {
    if (value === undefined) setInternal(next);
    onValueChange?.(next);
  }

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const created = incoming.map((file, index): FileUploadItem => {
      let error: string | undefined;
      if (file.size > maxSize) error = `حجم فایل از حد مجاز ${formatBytes(maxSize)} بیشتر است.`;
      if (accept) {
        const tokens = accept.split(",").map((token) => token.trim().toLowerCase());
        const valid = tokens.some((token) => token.startsWith(".")
          ? file.name.toLowerCase().endsWith(token)
          : token.endsWith("/*") ? file.type.startsWith(token.slice(0, -1)) : file.type === token);
        if (!valid) error = "نوع این فایل مجاز نیست.";
      }
      return {
        id: `${file.name}-${file.size}-${file.lastModified}-${index}`,
        file,
        error,
        previewUrl: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
      };
    });
    if (!multiple) items.forEach((item) => { if (item.previewUrl) URL.revokeObjectURL(item.previewUrl); });
    const next = multiple ? [...items, ...created] : created.slice(0, 1);
    commit(next);
    if (inputRef.current) inputRef.current.value = "";
  }

  function remove(itemId: string) {
    const target = items.find((item) => item.id === itemId);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    commit(items.filter((item) => item.id !== itemId));
  }

  return (
    <div className={cn("flex w-full flex-col gap-3", className)} dir="rtl" lang="fa">
      <label
        htmlFor={id}
        onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!disabled && event.dataTransfer.files?.length) addFiles(event.dataTransfer.files);
        }}
        className={cn(
          "flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center text-sm text-[#818169] transition-colors",
          dragging && "border-[#17794F] bg-[#17794F]/5",
          disabled && "pointer-events-none opacity-50",
          !disabled && "hover:bg-[#EEEFE3]/50",
        )}
      >
        <UploadIcon className="size-5 text-[#17794F]" />
        <span className="font-semibold text-[#1A3537]">{label}</span>
        <span className="text-xs">{description ?? `حداکثر ${formatBytes(maxSize)}${accept ? ` · ${accept}` : ""}`}</span>
        <input
          ref={inputRef}
          id={id}
          type="file"
          className="sr-only"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          onChange={(event) => { if (event.target.files?.length) addFiles(event.target.files); }}
        />
      </label>
      {items.length > 0 && (
        <ul className="flex flex-col gap-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-3 rounded-lg border border-[#1A3537]/10 bg-white p-3">
              {item.previewUrl
                ? <img src={item.previewUrl} alt="" className="size-10 rounded-md object-cover" />
                : <FileIcon className="size-5 shrink-0 text-[#818169]" />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[#1A3537]"><bdi dir="ltr">{item.file.name}</bdi></p>
                <p className="text-xs text-[#818169]">{formatBytes(item.file.size)}{item.error && <span className="text-[#C34D32]"> · {item.error}</span>}</p>
              </div>
              <button type="button" disabled={disabled} onClick={() => remove(item.id)} aria-label="حذف فایل" className="rounded-md p-2 text-[#C34D32] hover:bg-red-50 disabled:opacity-50">
                <XIcon className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
