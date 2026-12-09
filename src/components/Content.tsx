import { colors } from "../utils/theme";
import React, { useEffect, useRef, useState } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeHighlight from "rehype-highlight";
import { useNavigate } from "react-router-dom";
import {
  ContentContainer,
  NavigationButtons,
  NavigationButton,
  CodeBlockContainer,
  CopyButton,
} from "../styles/components/Content";
import {
  LoadingOutlined,
  LeftOutlined,
  RightOutlined,
  CopyOutlined,
  CheckOutlined,
} from "@ant-design/icons";
import { Spin, message, Button } from "antd";
import fetchContent from "../utils/fetchContent";
import { steps } from "../constants/learningSteps/steps";
import { LearnContentProps } from "../types/components/Content.types";
import "highlight.js/styles/github.css";

interface CodeBlockProps {
  children: React.ReactNode;
}

/** Renders a `<pre>` code block with a Copy button that reads rendered `textContent`. */
const CodeBlock: React.FC<CodeBlockProps> = ({ children }) => {
  const preRef = useRef<HTMLPreElement>(null);
  const timeoutRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    const codeText = preRef.current?.textContent ?? "";
    if (!navigator.clipboard?.writeText) {
      void message.error("Clipboard is unavailable");
      return;
    }

    try {
      await navigator.clipboard.writeText(codeText);
      if (!mountedRef.current) return;
      setCopied(true);
      void message.success("Copied to clipboard!");
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = window.setTimeout(() => {
        setCopied(false);
        timeoutRef.current = null;
      }, 2000);
    } catch {
      if (!mountedRef.current) return;
      void message.error("Failed to copy to clipboard");
    }
  };

  return (
    <CodeBlockContainer>
      <pre ref={preRef}>{children}</pre>
      <CopyButton
        type="button"
        aria-label={copied ? "Copied" : "Copy code"}
        onClick={() => {
          void handleCopy();
        }}
      >
        {copied ? <CheckOutlined /> : <CopyOutlined />}
      </CopyButton>
    </CodeBlockContainer>
  );
};

const markdownComponents: Components = {
  pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
};

const LearnContent: React.FC<LearnContentProps> = ({ file }) => {
  const [content, setContent] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;

    const loadContent = async () => {
      try {
        setLoading(true);
        const contentData = await fetchContent(file);
        if (cancelled) return;
        setContent(contentData);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError("Failed to load content");
        console.error(err);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadContent();
    return () => {
      cancelled = true;
    };
  }, [file]);

  const currentIndex = steps.findIndex((step) =>
    step.link.includes(file.split(".")[0])
  );

  const handlePrevious = () => {
    if (currentIndex > 0) {
      navigate(steps[currentIndex - 1].link);
    }
  };

  const handleNext = () => {
    if (currentIndex < steps.length - 1) {
      navigate(steps[currentIndex + 1].link);
    }
  };

  const handleExitLearning = () => {
    navigate("/");
  };

  if (loading) {
    return (
      <div
        style={{
          flex: 1,
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Spin
          indicator={
            <LoadingOutlined style={{ fontSize: 42, color: colors.primary }} spin />
          }
        />
      </div>
    );
  }

  if (error) {
    return <div>Error: {error}</div>;
  }

  return (
    <ContentContainer>
      {currentIndex !== steps.length - 1 && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "12px" }}>
          <Button
            type="link"
            onClick={handleExitLearning}
            style={{
              background: "transparent",
              border: "none",
              color: "#6b7280",
              cursor: "pointer",
              fontSize: "0.9rem",
              textDecoration: "underline",
              padding: 0,
              height: "auto",
            }}
          >
            Exit learning
          </Button>
        </div>
      )}
      {content && (
        <ReactMarkdown
          key={file}
          rehypePlugins={[rehypeRaw, rehypeHighlight]}
          components={markdownComponents}
        >
          {content}
        </ReactMarkdown>
      )}
      <NavigationButtons>
        <NavigationButton
          onClick={handlePrevious}
          disabled={currentIndex === 0}
        >
          <LeftOutlined /> Previous
        </NavigationButton>
        {currentIndex === steps.length - 1 ? (
          <NavigationButton onClick={handleExitLearning}>
            Finish
          </NavigationButton>
        ) : (
          <NavigationButton onClick={handleNext}>
            Next <RightOutlined />
          </NavigationButton>
        )}
      </NavigationButtons>
    </ContentContainer>
  );
};

export default LearnContent;
