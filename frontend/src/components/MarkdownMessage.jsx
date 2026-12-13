import React from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import remarkGfm from "remark-gfm";

const INLINE_CITATION_RE = /(\[\d+(?:\s*,\s*\d+)*\])/g;

function renderTextWithCitations(text, citationsByNumber, onSelectCitation, keyPrefix) {
  const parts = text.split(INLINE_CITATION_RE);
  if (parts.length === 1) return text;

  return parts.map((part, idx) => {
    const match = part.match(/^\[(\d+(?:\s*,\s*\d+)*)\]$/);
    if (!match) return part;

    const nums = match[1]
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));

    const validButtons = nums
      .map((num, nIdx) => {
        const citation = citationsByNumber[num];
        if (!citation) return null;
        return (
          <button
            key={`${keyPrefix}-${idx}-${nIdx}`}
            type="button"
            onClick={() => onSelectCitation?.(citation)}
            title={`${citation.documentName} · Page ${citation.pageNumber}`}
            className="mx-0.5 inline-flex items-center rounded-md bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-300 ring-1 ring-inset ring-indigo-400/30 transition hover:bg-indigo-500/25"
          >
            [{num}]
          </button>
        );
      })
      .filter(Boolean);

    return validButtons.length > 0 ? validButtons : "";
  });
}

function transformInlineCitations(children, citationsByNumber, onSelectCitation) {
  if (!citationsByNumber || Object.keys(citationsByNumber).length === 0) {
    return children;
  }

  const processNode = (node, keyPrefix) => {
    if (typeof node === "string") {
      return renderTextWithCitations(node, citationsByNumber, onSelectCitation, keyPrefix);
    }

    if (Array.isArray(node)) {
      return node.map((child, idx) => processNode(child, `${keyPrefix}-${idx}`));
    }

    if (React.isValidElement(node) && node.props?.children !== undefined) {
      return React.cloneElement(
        node,
        undefined,
        processNode(node.props.children, `${keyPrefix}-el`)
      );
    }

    return node;
  };

  return processNode(children, "cit");
}

export function MarkdownMessage({ content, citations = [], onSelectCitation }) {
  const citationsByNumber = {};
  for (const c of citations) {
    citationsByNumber[c.citationNumber] = c;
  }

  const wrap = (Tag) => ({ children }) => (
    <Tag>{transformInlineCitations(children, citationsByNumber, onSelectCitation)}</Tag>
  );

  return (
    <div className="markdown-body">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          p: wrap("p"),
          li: wrap("li"),
          td: wrap("td"),
          th: wrap("th"),
          h1: wrap("h1"),
          h2: wrap("h2"),
          h3: wrap("h3"),
          blockquote: wrap("blockquote"),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
