"use client";

import React, { useState } from "react";
import { Sprout, Apple, Wheat, Droplets, Flame, Package } from "lucide-react";

function CategoryFallbackIcon({ category, className }: { category: string; className?: string }) {
  const c = category.toLowerCase();
  if (c.includes("fruit")) return <Apple className={className} />;
  if (c.includes("grain") || c.includes("pulse") || c.includes("rice")) return <Wheat className={className} />;
  if (c.includes("dairy") || c.includes("oil") || c.includes("beverage")) return <Droplets className={className} />;
  if (c.includes("spice") || c.includes("masala")) return <Flame className={className} />;
  if (c.includes("package") || c.includes("snack")) return <Package className={className} />;
  return <Sprout className={className} />;
}

export function ProductThumbnail({
  name,
  category,
  imageUrl,
  size = "md",
}: {
  name: string;
  category: string;
  imageUrl?: string | null;
  size?: "sm" | "md" | "lg" | "card";
}) {
  const [broken, setBroken] = useState(false);

  const dims =
    size === "card"
      ? "w-full h-48 sm:h-52 rounded-t-[4px]"
      : size === "sm"
        ? "w-10 h-10 rounded-[4px]"
        : size === "lg"
          ? "w-16 h-16 rounded-[6px]"
          : "w-12 h-12 rounded-[6px]";

  const iconDims =
    size === "card"
      ? "w-14 h-14"
      : size === "sm"
        ? "w-4 h-4"
        : size === "lg"
          ? "w-7 h-7"
          : "w-5 h-5";

  if (imageUrl && !broken) {
    return (
      <div
        className={`${dims} shrink-0 overflow-hidden ${
          size === "card" ? "bg-[#F8FAFC] border-b border-[#E2E8F0]" : "border border-[#E2E8F0] bg-white"
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt={name}
          onError={() => setBroken(true)}
          className={size === "card" ? "w-full h-full object-cover" : "w-full h-full object-cover"}
        />
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dims} shrink-0 ${
        size === "card"
          ? "border-b border-[#047857]/15 bg-gradient-to-br from-[#ECFDF5] to-[#F8FAFC]"
          : "border border-[#047857]/15 bg-[#ECFDF5]"
      } text-[#047857] flex items-center justify-center`}
    >
      <CategoryFallbackIcon category={category} className={iconDims} />
    </div>
  );
}

/**
 * Compresses any chosen browser image file to a clean JPEG/WebP Data URL (~20-60 KB)
 * so product photos persist safely in PostgreSQL without external S3 CORS setup.
 */
export function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Please select a valid image file (PNG, JPG, WebP)."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read selected image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Unsupported or corrupted image file."));
      img.onload = () => {
        const maxSide = 640;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas image processing unavailable."));
          return;
        }
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
        if (dataUrl.length > 350_000) {
          resolve(canvas.toDataURL("image/jpeg", 0.65));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
