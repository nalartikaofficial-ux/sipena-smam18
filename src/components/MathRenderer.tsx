'use client';

import React, { useMemo } from 'react';
import katex from 'katex';

interface MathRendererProps {
  html: string;
  className?: string;
}

function renderLatexInHtml(input: string): string {
  if (!input) return '';

  // Replace display math $$...$$ and \[...\]
  let out = input.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => {
    try {
      return katex.renderToString(tex.trim(), { displayMode: true, throwOnError: false });
    } catch {
      return `$$${tex}$$`;
    }
  });

  out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => {
    try {
      return katex.renderToString(tex.trim(), { displayMode: true, throwOnError: false });
    } catch {
      return `\\[${tex}\\]`;
    }
  });

  // Replace inline math $...$ and \(...\)
  out = out.replace(/(?<!\\)\$([^$\n]+?)\$/g, (_, tex) => {
    try {
      return katex.renderToString(tex.trim(), { displayMode: false, throwOnError: false });
    } catch {
      return `$${tex}$`;
    }
  });

  out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_, tex) => {
    try {
      return katex.renderToString(tex.trim(), { displayMode: false, throwOnError: false });
    } catch {
      return `\\(${tex}\\)`;
    }
  });

  return out;
}

export function MathRenderer({ html, className = '' }: MathRendererProps) {
  const rendered = useMemo(() => renderLatexInHtml(html), [html]);

  return (
    <div
      className={`rich-content ${className}`}
      dangerouslySetInnerHTML={{ __html: rendered }}
    />
  );
}
