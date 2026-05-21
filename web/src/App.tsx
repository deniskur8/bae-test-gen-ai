import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import {
  FileText,
  Play,
  Square,
  Copy,
  AlertCircle,
  RefreshCw,
  Loader2,
  ChevronDown,
  ChevronRight,
  Pencil,
  FileCode,
  Zap,
  Shield,
  Download,
  GripVertical,
  Trash2,
  Check,
  Clock,
  Terminal,
  Plus,
  Save,
  Settings,
  Send,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Search,
  Moon,
  Sun,
  ChevronsUpDown,
  CopyPlus,
  Info,
} from "lucide-react";
import {
  DndContext,
  DragOverlay,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import * as Collapsible from "@radix-ui/react-collapsible";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

import { useGenerate } from "@/hooks/use-generate";
import { loadPromptList, loadEcrList } from "@/lib/ecr-loader";
import type { PromptFile, EcrFile } from "@/lib/ecr-loader";
import type { TestCase, TestStep, TestGenerationResult } from "@/types/test-case";
import {
  loadJiraConfig,
  saveJiraConfig,
  isJiraConfigured,
  testJiraConnection,
  sendAllTestCases,
  searchEcrs,
  fetchEcrDetail,
  formatEcrAsText,
  fetchProjectComponents,
  type JiraConfig,
  type JiraComponent,
  type SendResult,
  type EcrSearchResult,
} from "@/lib/jira";

export default function App() {
  // Prompt state
  const [prompts, setPrompts] = useState<PromptFile[]>([]);
  const [selectedPrompt, setSelectedPrompt] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [promptMode, setPromptMode] = useState<"file" | "custom">("file");
  const [showPromptPreview, setShowPromptPreview] = useState(false);

  // ECR state
  const [ecrs, setEcrs] = useState<EcrFile[]>([]);
  const [selectedEcr, setSelectedEcr] = useState("");
  const [ecrText, setEcrText] = useState("");
  const [ecrMode, setEcrMode] = useState<"file" | "jira">("file");

  // Jira ECR search state
  const [ecrSearchQuery, setEcrSearchQuery] = useState("");
  const [ecrSearchResults, setEcrSearchResults] = useState<EcrSearchResult[]>([]);
  const [ecrSearching, setEcrSearching] = useState(false);
  const [ecrFetching, setEcrFetching] = useState(false);
  const [showEcrDropdown, setShowEcrDropdown] = useState(false);
  const ecrSearchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ecrSearchContainerRef = useRef<HTMLDivElement>(null);

  // Dark mode
  const [dark, setDark] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("theme") === "dark";
    }
    return false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("theme", dark ? "dark" : "light");
  }, [dark]);

  // Results state
  const [activeTab, setActiveTab] = useState<"cases" | "json">("cases");

  // Expand/collapse all — increment to signal cards to sync
  const [expandCollapseSignal, setExpandCollapseSignal] = useState<{ expanded: boolean; key: number }>({ expanded: true, key: 0 });

  // Editable result — local copy that the user can mutate
  const [editableResult, setEditableResult] = useState<TestGenerationResult | null>(null);

  // Jira state
  const [jiraConfig, setJiraConfig] = useState<JiraConfig>(loadJiraConfig);
  const [showJiraSettings, setShowJiraSettings] = useState(false);
  const [showSendToJira, setShowSendToJira] = useState(false);

  const { result, isLoading, error, elapsed, finalElapsed, streamText, rawOutput, truncated, rawMentions, generate, cancel, reset } =
    useGenerate();

  // Sync generation result into editable copy
  useEffect(() => {
    if (result) {
      setEditableResult(JSON.parse(JSON.stringify(result)));
    }
  }, [result]);

  // Load prompts + ECRs on mount
  useEffect(() => {
    loadPromptList()
      .then((list) => {
        setPrompts(list);
        if (list.length > 0) {
          const latest = list[list.length - 1];
          setSelectedPrompt(latest.name);
          setSystemPrompt(latest.content);
        }
      })
      .catch(() => toast.error("Failed to load prompt files"));

    loadEcrList()
      .then(setEcrs)
      .catch(() => toast.error("Failed to load ECR list"));

  }, []);

  const handlePromptSelect = useCallback(
    (value: string) => {
      setSelectedPrompt(value);
      const prompt = prompts.find((p) => p.name === value);
      if (prompt) setSystemPrompt(prompt.content);
    },
    [prompts]
  );

  const handleEcrSelect = useCallback(
    (value: string) => {
      setSelectedEcr(value);
      const ecr = ecrs.find((e) => e.name === value);
      if (ecr) setEcrText(ecr.content);
    },
    [ecrs]
  );

  const handleGenerate = useCallback(() => {
    if (!ecrText.trim()) {
      toast.error("Please enter an ECR before generating");
      return;
    }
    if (!systemPrompt.trim()) {
      toast.error("No system prompt loaded");
      return;
    }
    reset();
    setEditableResult(null);
    setActiveTab("cases");
    generate(systemPrompt, ecrText);
  }, [systemPrompt, ecrText, generate, reset]);

  const handleCopyJson = useCallback(async () => {
    const data = editableResult ?? result;
    if (!data) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      toast.success("JSON copied to clipboard");
    } catch {
      toast.error("Failed to copy to clipboard");
    }
  }, [editableResult, result]);

  const handleExportJson = useCallback(() => {
    const data = editableResult ?? result;
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${data.mte_summary.toLowerCase().replace(/\s+/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("JSON file downloaded");
  }, [editableResult, result]);

  // --- ECR search handlers ---
  const handleEcrSearch = useCallback(
    (query: string) => {
      setEcrSearchQuery(query);
      setShowEcrDropdown(true);

      // Clear previous timer
      if (ecrSearchTimerRef.current) clearTimeout(ecrSearchTimerRef.current);

      if (!query.trim() || !isJiraConfigured(jiraConfig)) {
        setEcrSearchResults([]);
        return;
      }

      // Debounce 400ms
      ecrSearchTimerRef.current = setTimeout(async () => {
        setEcrSearching(true);
        try {
          const results = await searchEcrs(query, jiraConfig);
          setEcrSearchResults(results);
        } catch {
          setEcrSearchResults([]);
        }
        setEcrSearching(false);
      }, 400);
    },
    [jiraConfig]
  );

  const handleEcrSelect_Jira = useCallback(
    async (result: EcrSearchResult) => {
      setEcrSearchQuery(result.key);
      setShowEcrDropdown(false);
      setEcrFetching(true);

      try {
        const detail = await fetchEcrDetail(result.key, jiraConfig);
        const formatted = formatEcrAsText(detail);
        setEcrText(formatted);
        setSelectedEcr("");
        toast.success(`Loaded ${result.key}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to fetch ECR");
      }

      setEcrFetching(false);
    },
    [jiraConfig]
  );

  // Close ECR dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ecrSearchContainerRef.current && !ecrSearchContainerRef.current.contains(e.target as Node)) {
        setShowEcrDropdown(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // --- Step mutation handlers ---
  const handleUpdateStep = useCallback(
    (caseIdx: number, stepIdx: number, updated: TestStep) => {
      setEditableResult((prev) => {
        if (!prev) return prev;
        const next = JSON.parse(JSON.stringify(prev)) as TestGenerationResult;
        next.test_cases[caseIdx].steps[stepIdx] = updated;
        return next;
      });
    },
    []
  );

  const handleDeleteStep = useCallback(
    (caseIdx: number, stepIdx: number) => {
      setEditableResult((prev) => {
        if (!prev) return prev;
        const next = JSON.parse(JSON.stringify(prev)) as TestGenerationResult;
        next.test_cases[caseIdx].steps.splice(stepIdx, 1);
        // Re-number remaining steps
        next.test_cases[caseIdx].steps.forEach((s, i) => {
          s.step = i + 1;
        });
        return next;
      });
      toast.success("Step deleted");
    },
    []
  );

  const handleReorderSteps = useCallback(
    (caseIdx: number, oldIndex: number, newIndex: number) => {
      setEditableResult((prev) => {
        if (!prev) return prev;
        const next = JSON.parse(JSON.stringify(prev)) as TestGenerationResult;
        next.test_cases[caseIdx].steps = arrayMove(
          next.test_cases[caseIdx].steps,
          oldIndex,
          newIndex
        );
        // Re-number
        next.test_cases[caseIdx].steps.forEach((s, i) => {
          s.step = i + 1;
        });
        return next;
      });
    },
    []
  );

  const handleAddStep = useCallback(
    (caseIdx: number) => {
      setEditableResult((prev) => {
        if (!prev) return prev;
        const next = JSON.parse(JSON.stringify(prev)) as TestGenerationResult;
        const steps = next.test_cases[caseIdx].steps;
        steps.push({
          step: steps.length + 1,
          action: "",
          data: "None",
          expected_result: "",
        });
        return next;
      });
    },
    []
  );

  const handleDeleteTestCase = useCallback(
    (caseIdx: number) => {
      setEditableResult((prev) => {
        if (!prev) return prev;
        const next = JSON.parse(JSON.stringify(prev)) as TestGenerationResult;
        next.test_cases.splice(caseIdx, 1);
        return next;
      });
      toast.success("Test case deleted");
    },
    []
  );

  const handleDuplicateTestCase = useCallback(
    (caseIdx: number) => {
      setEditableResult((prev) => {
        if (!prev) return prev;
        const next = JSON.parse(JSON.stringify(prev)) as TestGenerationResult;
        const copy = JSON.parse(JSON.stringify(next.test_cases[caseIdx]));
        copy.summary = copy.summary + " (copy)";
        next.test_cases.splice(caseIdx + 1, 0, copy);
        return next;
      });
      toast.success("Test case duplicated");
    },
    []
  );

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (!isLoading && ecrText.trim() && systemPrompt.trim()) {
          handleGenerate();
        }
      }
      if (e.key === "Escape" && isLoading) {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [isLoading, ecrText, systemPrompt, handleGenerate, cancel]);

  const displayResult = editableResult ?? result;
  const funcCount = displayResult?.test_cases?.filter((t) => t.test_type === "Functional").length ?? 0;
  const regCount = displayResult?.test_cases?.filter((t) => t.test_type === "Regression").length ?? 0;

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b bg-card">
        <div className="h-1 bg-primary" />
        <div className="mx-auto flex max-w-[1400px] items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            <img
              src="/bae-logo.svg"
              alt="BAE Systems"
              className="h-8"
            />
            <Separator orientation="vertical" className="h-6" />
            <div>
              <p className="text-sm font-semibold tracking-tight">
                ERP Test Case Generator
              </p>
              <p className="text-xs text-muted-foreground">
                ERPTM &middot; X-Ray test cases
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {displayResult && (
              <>
                <Button variant="outline" size="sm" onClick={handleCopyJson}>
                  <Copy className="mr-2 h-3.5 w-3.5" />
                  Copy JSON
                </Button>
                <Button variant="outline" size="sm" onClick={handleExportJson}>
                  <Download className="mr-2 h-3.5 w-3.5" />
                  Export
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    if (!isJiraConfigured(jiraConfig)) {
                      setShowJiraSettings(true);
                      toast.error("Configure Jira settings first");
                    } else {
                      setShowSendToJira(true);
                    }
                  }}
                >
                  <Send className="mr-2 h-3.5 w-3.5" />
                  Send to Jira
                </Button>
              </>
            )}
            <Separator orientation="vertical" className="h-6 mx-1" />
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => setDark(!dark)}
              title={dark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => setShowJiraSettings(true)}
            >
              <Settings className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1400px] px-6 py-6">
        <div className="grid gap-6 xl:grid-cols-[440px_1fr]">
          {/* Left panel — configuration */}
          <div className="space-y-4">
            {/* System Prompt Section */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileCode className="h-4 w-4 text-primary" />
                    <CardTitle className="text-sm font-semibold uppercase tracking-wide">
                      System Prompt
                    </CardTitle>
                  </div>
                  <div className="flex rounded-md border bg-muted p-0.5">
                    <button
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        promptMode === "file"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                      onClick={() => setPromptMode("file")}
                    >
                      From File
                    </button>
                    <button
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        promptMode === "custom"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                      onClick={() => setPromptMode("custom")}
                    >
                      Custom
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {promptMode === "file" ? (
                  <>
                    <Select value={selectedPrompt} onValueChange={handlePromptSelect}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a prompt version..." />
                      </SelectTrigger>
                      <SelectContent>
                        {prompts.map((p) => (
                          <SelectItem key={p.name} value={p.name}>
                            <span className="font-mono text-xs">{p.name}</span>
                            <span className="ml-2 text-xs text-muted-foreground">
                              ({(p.content.length / 1024).toFixed(1)}KB)
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {/* Collapsible preview */}
                    <button
                      className="flex w-full items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
                      onClick={() => setShowPromptPreview(!showPromptPreview)}
                    >
                      {showPromptPreview ? (
                        <ChevronDown className="h-3 w-3" />
                      ) : (
                        <ChevronRight className="h-3 w-3" />
                      )}
                      {showPromptPreview ? "Hide preview" : "Preview prompt"}
                      {selectedPrompt && (
                        <span className="ml-auto text-muted-foreground/60">
                          {systemPrompt.split("\n").length} lines
                        </span>
                      )}
                    </button>

                    {showPromptPreview && (
                      <div className="rounded-md border bg-muted/30">
                        <ScrollArea className="h-[250px]">
                          <pre className="p-3 text-[11px] font-mono text-muted-foreground whitespace-pre-wrap break-words leading-relaxed">
                            {systemPrompt}
                          </pre>
                        </ScrollArea>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex items-center gap-2">
                      <Pencil className="h-3 w-3 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">
                        Write or paste your own system prompt
                      </span>
                    </div>
                    <Textarea
                      placeholder="Enter your system prompt here..."
                      value={systemPrompt}
                      onChange={(e) => {
                        setSystemPrompt(e.target.value);
                        setSelectedPrompt("");
                      }}
                      className="min-h-[200px] font-mono text-[11px] leading-relaxed"
                    />
                  </>
                )}

                {systemPrompt && (
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{(systemPrompt.length / 1024).toFixed(1)} KB</span>
                    <Separator orientation="vertical" className="h-3" />
                    <span>~{Math.ceil(systemPrompt.length / 4).toLocaleString()} tokens</span>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* ECR Input Section */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-primary" />
                    <CardTitle className="text-sm font-semibold uppercase tracking-wide">
                      Change Request (ECR)
                    </CardTitle>
                  </div>
                  <div className="flex rounded-md border bg-muted p-0.5">
                    <button
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        ecrMode === "file"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                      onClick={() => setEcrMode("file")}
                    >
                      Local
                    </button>
                    <button
                      className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                        ecrMode === "jira"
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                      onClick={() => {
                        if (!isJiraConfigured(jiraConfig)) {
                          setShowJiraSettings(true);
                          toast.error("Configure Jira settings first");
                          return;
                        }
                        setEcrMode("jira");
                      }}
                    >
                      From Jira
                    </button>
                  </div>
                </div>
                <CardDescription className="text-xs">
                  {ecrMode === "file"
                    ? "Select a saved ECR or paste one manually"
                    : "Search Jira for an ECR by key or keywords"
                  }
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {ecrMode === "file" ? (
                  <>
                    {ecrs.length > 0 && (
                      <Select value={selectedEcr} onValueChange={handleEcrSelect}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select a saved ECR..." />
                        </SelectTrigger>
                        <SelectContent>
                          {ecrs.map((ecr) => (
                            <SelectItem key={ecr.name} value={ecr.name}>
                              <span className="font-mono text-xs">{ecr.name}</span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </>
                ) : (
                  <div ref={ecrSearchContainerRef} className="relative">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        placeholder="Type ECR key (e.g. ECR-7167) or keywords..."
                        value={ecrSearchQuery}
                        onChange={(e) => handleEcrSearch(e.target.value)}
                        onFocus={() => ecrSearchResults.length > 0 && setShowEcrDropdown(true)}
                        className="pl-8 font-mono text-xs"
                      />
                      {(ecrSearching || ecrFetching) && (
                        <Loader2 className="absolute right-2.5 top-2.5 h-3.5 w-3.5 animate-spin text-muted-foreground" />
                      )}
                    </div>

                    {/* Search results dropdown */}
                    {showEcrDropdown && ecrSearchResults.length > 0 && (
                      <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover shadow-md">
                        <ScrollArea className="max-h-[200px]">
                          {ecrSearchResults.map((r) => (
                            <button
                              key={r.key}
                              className="flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-muted/50 transition-colors"
                              onClick={() => handleEcrSelect_Jira(r)}
                            >
                              <span className="font-mono text-xs font-medium text-primary shrink-0 mt-0.5">
                                {r.key}
                              </span>
                              <span className="text-xs text-muted-foreground truncate">
                                {r.summary}
                              </span>
                            </button>
                          ))}
                        </ScrollArea>
                      </div>
                    )}

                    {/* No results message */}
                    {showEcrDropdown && ecrSearchQuery.trim() && !ecrSearching && ecrSearchResults.length === 0 && (
                      <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover shadow-md px-3 py-2">
                        <p className="text-xs text-muted-foreground">No ECRs found</p>
                      </div>
                    )}
                  </div>
                )}

                <Textarea
                  placeholder="Paste ECR content here...&#10;&#10;Title: ...&#10;Labels: ...&#10;Components: ...&#10;&#10;Description:&#10;Requirement/Issue: ...&#10;Exact Change Required: ..."
                  value={ecrText}
                  onChange={(e) => setEcrText(e.target.value)}
                  className="min-h-[220px] font-mono text-[11px] leading-relaxed"
                />
              </CardContent>
            </Card>

            {/* Generate Button */}
            {isLoading ? (
              <Button
                variant="destructive"
                className="w-full h-12 text-sm"
                onClick={cancel}
              >
                <Square className="mr-2 h-4 w-4" />
                Cancel Generation &middot; {elapsed}s
              </Button>
            ) : (
              <Button
                className="w-full h-12 text-sm font-semibold"
                onClick={handleGenerate}
                disabled={!ecrText.trim() || !systemPrompt.trim()}
              >
                <Play className="mr-2 h-4 w-4" />
                Generate Test Cases
              </Button>
            )}
          </div>

          {/* Right panel — results */}
          <div className="min-w-0">
            {/* Error State */}
            {error && (
              <ErrorView
                error={error}
                rawOutput={rawOutput}
                onRetry={handleGenerate}
              />
            )}

            {/* Loading State — Live Stream */}
            {isLoading && <StreamView streamText={streamText} elapsed={elapsed} />}

            {/* Empty State */}
            {!displayResult && !isLoading && !error && <EmptyState />}

            {/* Truncation Warning */}
            {truncated && displayResult && (
              <Card className="border-amber-500/50 bg-amber-500/5 mb-4">
                <CardContent className="flex items-start gap-3 p-4">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-amber-500">
                      Output was truncated
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      The model ran out of tokens and only generated {displayResult.test_cases?.length ?? 0} test case(s).
                      The prompt may be too large — try a shorter prompt version or reduce the expected test count.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleGenerate}>
                    <RefreshCw className="mr-2 h-3 w-3" />
                    Retry
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Dropped test cases warning */}
            {!truncated && displayResult && rawMentions > (displayResult.test_cases?.length ?? 0) && (
              <Card className="border-amber-500/50 bg-amber-500/5 mb-4">
                <CardContent className="flex items-start gap-3 p-4">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-amber-500">
                      {rawMentions - (displayResult.test_cases?.length ?? 0)} test case(s) dropped during parsing
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      The model generated {rawMentions} test case(s) but only {displayResult.test_cases?.length ?? 0} had valid
                      JSON. Check the raw model output for details — retrying may produce cleaner output.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={handleGenerate}>
                    <RefreshCw className="mr-2 h-3 w-3" />
                    Retry
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Results */}
            {displayResult && !isLoading && (
              <ResultsView
                result={displayResult}
                activeTab={activeTab}
                onTabChange={setActiveTab}
                onCopyJson={handleCopyJson}
                funcCount={funcCount}
                regCount={regCount}
                finalElapsed={finalElapsed}
                rawOutput={rawOutput}
                onUpdateStep={handleUpdateStep}
                onDeleteStep={handleDeleteStep}
                onReorderSteps={handleReorderSteps}
                onAddStep={handleAddStep}
                onDeleteTestCase={handleDeleteTestCase}
                onDuplicateTestCase={handleDuplicateTestCase}
                expandCollapseSignal={expandCollapseSignal}
                onExpandAll={() => setExpandCollapseSignal(prev => ({ expanded: true, key: prev.key + 1 }))}
                onCollapseAll={() => setExpandCollapseSignal(prev => ({ expanded: false, key: prev.key + 1 }))}
              />
            )}
          </div>
        </div>
      </main>

      {/* Jira Settings Dialog */}
      <JiraSettingsDialog
        open={showJiraSettings}
        onOpenChange={setShowJiraSettings}
        config={jiraConfig}
        onSave={(config) => {
          setJiraConfig(config);
          saveJiraConfig(config);
          toast.success("Jira settings saved");
        }}
      />

      {/* Send to Jira Dialog */}
      {displayResult && (
        <SendToJiraDialog
          open={showSendToJira}
          onOpenChange={setShowSendToJira}
          result={displayResult}
          config={jiraConfig}
        />
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <div className="rounded-full bg-muted p-5 mb-5">
        <Shield className="h-10 w-10 text-muted-foreground/40" />
      </div>
      <p className="text-base font-medium text-muted-foreground">
        Ready to generate
      </p>
      <p className="mt-1.5 text-sm text-muted-foreground/60 max-w-sm">
        Select a system prompt version, paste an ECR, and hit Generate to create
        X-Ray test case skeletons
      </p>
    </div>
  );
}

function getTroubleshootingTip(error: string): { title: string; steps: string[] } | null {
  const e = error.toLowerCase();
  if (e.includes("api_key not set")) {
    return {
      title: "LLM API key not configured",
      steps: [
        "Copy .env.example to .env at the project root",
        "Set LLM_API_KEY to your Electra key, then restart the dev server",
      ],
    };
  }
  if (e.includes("503") || e.includes("econnrefused") || e.includes("failed to fetch") || e.includes("not reachable") || e.includes("connection failed")) {
    return {
      title: "LLM endpoint not reachable",
      steps: [
        "Confirm you are on the BAE network (VPN if remote)",
        "Check LLM_BASE_URL in .env points to a host you can reach",
        "If a corporate proxy is set, ensure NO_PROXY covers *.electra.lan",
      ],
    };
  }
  if (e.includes("401") || e.includes("403") || e.includes("unauthorized") || e.includes("forbidden")) {
    return {
      title: "Authentication failed",
      steps: [
        "API key is missing, invalid, or has expired",
        "Update LLM_API_KEY in .env and restart the dev server",
      ],
    };
  }
  if (e.includes("404") || e.includes("model not found") || e.includes("unknown model")) {
    return {
      title: "Model not available",
      steps: [
        "Confirm LLM_MODEL matches a model exposed by the endpoint",
        "Hit /api/llm-info to see the list of available models",
      ],
    };
  }
  if (e.includes("empty response") || e.includes("empty")) {
    return {
      title: "Model returned nothing",
      steps: [
        "Reasoning may have consumed all the output tokens — raise max_tokens or shorten the prompt",
        "Retry — large prompts occasionally produce empty completions",
      ],
    };
  }
  if (e.includes("malformed") || e.includes("failed to parse") || e.includes("missing test_cases")) {
    return {
      title: "Model produced malformed output",
      steps: [
        "Intermittent — retrying usually fixes it",
        "If it keeps failing, the ECR text may be too long or contain unusual formatting",
      ],
    };
  }
  return null;
}

function ErrorView({
  error,
  rawOutput,
  onRetry,
}: {
  error: string;
  rawOutput: string | null;
  onRetry: () => void;
}) {
  const [showRaw, setShowRaw] = useState(false);
  const tip = getTroubleshootingTip(error);

  return (
    <div className="space-y-3">
      <Card className="border-destructive/50 bg-destructive/5">
        <CardContent className="p-5 space-y-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
            <div className="flex-1 space-y-1">
              <p className="text-sm font-medium text-destructive">
                Generation failed
              </p>
              <p className="text-sm text-muted-foreground font-mono">{error}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="mr-2 h-3 w-3" />
              Retry
            </Button>
            {rawOutput && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowRaw(!showRaw)}
              >
                {showRaw ? "Hide" : "Show"} raw output ({rawOutput.length.toLocaleString()} chars)
              </Button>
            )}
          </div>
          {tip && (
            <div className="pt-2 border-t border-border/50 flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="space-y-1">
                <p className="text-xs font-medium text-muted-foreground">{tip.title}</p>
                <ul className="space-y-0.5">
                  {tip.steps.map((step, i) => (
                    <li key={i} className="text-xs text-muted-foreground/80">• {step}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {showRaw && rawOutput && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Raw Model Output
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-[500px]">
              <pre className="p-4 text-xs font-mono text-muted-foreground whitespace-pre-wrap break-words leading-relaxed">
                {rawOutput}
              </pre>
            </ScrollArea>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function StreamView({ streamText, elapsed }: { streamText: string; elapsed: number }) {
  const scrollRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [streamText]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">
          Generating test cases...{" "}
          <span className="font-mono font-medium text-foreground">{elapsed}s</span>
        </p>
        {streamText.length > 0 && (
          <span className="text-xs text-muted-foreground/60">
            {streamText.length.toLocaleString()} chars
          </span>
        )}
      </div>
      <Card>
        <CardContent className="p-0">
          <pre
            ref={scrollRef}
            className="h-[600px] overflow-auto p-4 text-xs font-mono text-muted-foreground whitespace-pre-wrap break-words leading-relaxed"
          >
            {streamText || "Waiting for model response..."}
            <span className="inline-block w-1.5 h-3.5 ml-0.5 bg-primary animate-pulse align-text-bottom" />
          </pre>
        </CardContent>
      </Card>
    </div>
  );
}

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}m ${s}s`;
}

function ResultsView({
  result,
  activeTab,
  onTabChange,
  onCopyJson,
  funcCount,
  regCount,
  finalElapsed,
  rawOutput,
  onUpdateStep,
  onDeleteStep,
  onReorderSteps,
  onAddStep,
  onDeleteTestCase,
  onDuplicateTestCase,
  expandCollapseSignal,
  onExpandAll,
  onCollapseAll,
}: {
  result: TestGenerationResult;
  activeTab: "cases" | "json";
  onTabChange: (tab: "cases" | "json") => void;
  onCopyJson: () => void;
  funcCount: number;
  regCount: number;
  finalElapsed: number | null;
  rawOutput: string | null;
  onUpdateStep: (caseIdx: number, stepIdx: number, updated: TestStep) => void;
  onDeleteStep: (caseIdx: number, stepIdx: number) => void;
  onReorderSteps: (caseIdx: number, oldIndex: number, newIndex: number) => void;
  onAddStep: (caseIdx: number) => void;
  onDeleteTestCase: (caseIdx: number) => void;
  onDuplicateTestCase: (caseIdx: number) => void;
  expandCollapseSignal: { expanded: boolean; key: number };
  onExpandAll: () => void;
  onCollapseAll: () => void;
}) {
  const [allState, setAllState] = useState(true);
  const [showRawOutput, setShowRawOutput] = useState(false);

  return (
    <div className="space-y-4">
      {/* Result Header */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-start justify-between">
            <div>
              <CardTitle className="text-lg">{result.mte_summary}</CardTitle>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                {(result.mte_labels ?? []).map((label) => (
                  <Badge key={label} variant="secondary" className="text-xs">
                    {label}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
          <Separator className="mt-3" />
          <div className="flex items-center gap-4 pt-1 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-primary" />
              <span className="text-sm font-medium">{funcCount}</span>
              <span className="text-xs text-muted-foreground">Functional</span>
            </div>
            <div className="flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-emerald-500" />
              <span className="text-sm font-medium">{regCount}</span>
              <span className="text-xs text-muted-foreground">Regression</span>
            </div>
            <Separator orientation="vertical" className="h-4" />
            <span className="text-xs text-muted-foreground">
              {result.test_cases?.length ?? 0} total test cases
            </span>
            {finalElapsed !== null && (
              <>
                <Separator orientation="vertical" className="h-4" />
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-xs font-mono font-medium text-muted-foreground">
                    {formatElapsed(finalElapsed)}
                  </span>
                </div>
              </>
            )}
          </div>
        </CardHeader>
      </Card>

      {/* Tab Bar */}
      <div className="flex items-center gap-2">
        <div className="flex rounded-lg border bg-muted p-1">
          <button
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              activeTab === "cases"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => onTabChange("cases")}
          >
            Test Cases
          </button>
          <button
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              activeTab === "json"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => onTabChange("json")}
          >
            Raw JSON
          </button>
        </div>

        {activeTab === "cases" && (
          <Button
            variant="ghost"
            size="sm"
            className="text-xs"
            onClick={() => {
              if (allState) {
                onCollapseAll();
              } else {
                onExpandAll();
              }
              setAllState(!allState);
            }}
          >
            <ChevronsUpDown className="mr-1.5 h-3 w-3" />
            {allState ? "Collapse All" : "Expand All"}
          </Button>
        )}

        {/* Show full output toggle */}
        {rawOutput && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto text-xs"
            onClick={() => setShowRawOutput(!showRawOutput)}
          >
            <Terminal className="mr-1.5 h-3 w-3" />
            {showRawOutput ? "Hide" : "Show"} Model Output
          </Button>
        )}
      </div>

      {/* Full Model Output (collapsible) */}
      {showRawOutput && rawOutput && (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Full Model Output
              </CardTitle>
              <span className="text-xs text-muted-foreground/60">
                {rawOutput.length.toLocaleString()} chars
              </span>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <ScrollArea className="h-[400px]">
              <pre className="p-4 text-xs font-mono text-muted-foreground whitespace-pre-wrap break-words leading-relaxed">
                {rawOutput}
              </pre>
            </ScrollArea>
          </CardContent>
        </Card>
      )}

      {/* Tab Content */}
      {activeTab === "cases" ? (
        <div className="space-y-4">
          {(result.test_cases ?? []).map((tc, idx) => (
            <TestCaseCard
              key={idx}
              testCase={tc}
              index={idx}
              expandCollapseSignal={expandCollapseSignal}
              onUpdateStep={(stepIdx, updated) => onUpdateStep(idx, stepIdx, updated)}
              onDeleteStep={(stepIdx) => onDeleteStep(idx, stepIdx)}
              onReorderSteps={(oldIndex, newIndex) => onReorderSteps(idx, oldIndex, newIndex)}
              onAddStep={() => onAddStep(idx)}
              onDelete={() => onDeleteTestCase(idx)}
              onDuplicate={() => onDuplicateTestCase(idx)}
            />
          ))}
        </div>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="flex items-center justify-end gap-2 px-4 pt-3">
              <Button variant="ghost" size="sm" onClick={onCopyJson}>
                <Copy className="mr-2 h-3 w-3" />
                Copy
              </Button>
            </div>
            <ScrollArea className="h-[600px]">
              <pre className="px-4 pb-4 text-xs font-mono whitespace-pre-wrap break-words leading-relaxed">
                {JSON.stringify(result, null, 2)}
              </pre>
            </ScrollArea>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function SortableStepRow({
  step,
  stepIdx,
  onEdit,
  onDelete,
}: {
  step: TestStep;
  stepIdx: number;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: `step-${stepIdx}` });

  // Non-dragged items slide smoothly; the dragged item becomes a faint placeholder
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.3 : 1,
  };

  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      className={isDragging ? "bg-muted/40" : ""}
    >
      <TableCell className="w-[40px] p-0">
        <button
          className="flex items-center justify-center w-full h-full py-2 cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-muted-foreground transition-colors"
          {...attributes}
          {...listeners}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      </TableCell>
      <TableCell className="font-mono text-xs text-muted-foreground font-medium w-[40px]">
        {step.step}
      </TableCell>
      <TableCell className="text-sm">{step.action}</TableCell>
      <TableCell className="text-xs text-muted-foreground/60 w-[80px]">
        {step.data === "None" ? "--" : step.data}
      </TableCell>
      <TableCell className="text-sm text-muted-foreground">
        {step.expected_result}
      </TableCell>
      <TableCell className="w-[80px]">
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
            onClick={onEdit}
          >
            <Pencil className="h-3 w-3" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
            onClick={onDelete}
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}

function StepEditDialog({
  step,
  open,
  onOpenChange,
  onSave,
}: {
  step: TestStep | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (updated: TestStep) => void;
}) {
  const [action, setAction] = useState("");
  const [data, setData] = useState("");
  const [expectedResult, setExpectedResult] = useState("");

  useEffect(() => {
    if (step) {
      setAction(step.action);
      setData(step.data);
      setExpectedResult(step.expected_result);
    }
  }, [step]);

  const handleSave = () => {
    if (!step) return;
    if (!action.trim()) {
      toast.error("Action cannot be empty");
      return;
    }
    if (!expectedResult.trim()) {
      toast.error("Expected result cannot be empty");
      return;
    }
    onSave({
      ...step,
      action: action.trim(),
      data: data.trim() || "None",
      expected_result: expectedResult.trim(),
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Step {step?.step}</DialogTitle>
          <DialogDescription>
            Modify the step details below
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Action
            </label>
            <Textarea
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className="min-h-[80px] text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Data
            </label>
            <Textarea
              value={data}
              onChange={(e) => setData(e.target.value)}
              className="min-h-[60px] text-sm font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Expected Result
            </label>
            <Textarea
              value={expectedResult}
              onChange={(e) => setExpectedResult(e.target.value)}
              className="min-h-[80px] text-sm"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSave}>
            <Save className="mr-2 h-3.5 w-3.5" />
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function formatTestCaseAsText(tc: TestCase, index: number): string {
  const lines: string[] = [];
  lines.push(`Test Case ${index + 1}: ${tc.summary}`);
  lines.push(`Type: ${tc.test_type}`);
  if (tc.description?.scenario) lines.push(`Scenario: ${tc.description.scenario}`);
  if (tc.description?.expected_result) lines.push(`Expected Result: ${tc.description.expected_result}`);
  if (tc.preconditions) lines.push(`Preconditions: ${tc.preconditions}`);
  lines.push("");
  lines.push("Steps:");
  (tc.steps ?? []).forEach((s) => {
    lines.push(`  ${s.step}. ${s.action}`);
    if (s.data && s.data !== "None") lines.push(`     Data: ${s.data}`);
    lines.push(`     Expected: ${s.expected_result}`);
  });
  return lines.join("\n");
}

function TestCaseCard({
  testCase,
  index,
  expandCollapseSignal,
  onUpdateStep,
  onDeleteStep,
  onReorderSteps,
  onAddStep,
  onDelete,
  onDuplicate,
}: {
  testCase: TestCase;
  index: number;
  expandCollapseSignal: { expanded: boolean; key: number };
  onUpdateStep: (stepIdx: number, updated: TestStep) => void;
  onDeleteStep: (stepIdx: number) => void;
  onReorderSteps: (oldIndex: number, newIndex: number) => void;
  onAddStep: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [editingStep, setEditingStep] = useState<{ step: TestStep; idx: number } | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<number | null>(null);
  const [deleteTestCaseConfirm, setDeleteTestCaseConfirm] = useState(false);
  const [flash, setFlash] = useState<"duplicate" | "delete" | null>(null);
  const [activeDragIdx, setActiveDragIdx] = useState<number | null>(null);

  // Respond to expand/collapse all signal
  useEffect(() => {
    setExpanded(expandCollapseSignal.expanded);
  }, [expandCollapseSignal.key]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const steps = testCase.steps ?? [];
  const sortableIds = steps.map((_, i) => `step-${i}`);

  const handleDragStart = (event: DragStartEvent) => {
    const idx = sortableIds.indexOf(event.active.id as string);
    setActiveDragIdx(idx >= 0 ? idx : null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragIdx(null);
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = sortableIds.indexOf(active.id as string);
    const newIndex = sortableIds.indexOf(over.id as string);
    if (oldIndex !== -1 && newIndex !== -1) {
      onReorderSteps(oldIndex, newIndex);
    }
  };

  const handleDeleteClick = (stepIdx: number) => {
    if (deleteConfirm === stepIdx) {
      onDeleteStep(stepIdx);
      setDeleteConfirm(null);
    } else {
      setDeleteConfirm(stepIdx);
      // Auto-clear confirm after 3s
      setTimeout(() => setDeleteConfirm(null), 3000);
    }
  };

  return (
    <>
      <Collapsible.Root open={expanded} onOpenChange={setExpanded} asChild>
      <Card className={`transition-colors duration-500 ${
        flash === "duplicate" ? "ring-2 ring-primary/50 bg-primary/5" :
        flash === "delete" ? "ring-2 ring-destructive/50 bg-destructive/5" : ""
      }`}>
        <CardHeader className="py-3 px-4">
          <div className="flex items-center justify-between gap-3">
            <Collapsible.Trigger asChild>
            <div
              className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer select-none"
            >
              {expanded ? (
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
              ) : (
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
              )}
              <CardTitle className="text-sm truncate leading-none">
                <span className="text-muted-foreground/60 mr-2 font-mono text-xs">
                  {String(index + 1).padStart(2, "0")}
                </span>
                {testCase.summary}
              </CardTitle>
            </div>
            </Collapsible.Trigger>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-muted-foreground">
                {testCase.steps?.length ?? 0} steps
              </span>
              <Badge
                variant={testCase.test_type === "Functional" ? "default" : "outline"}
                className={`text-xs ${
                  testCase.test_type === "Regression"
                    ? "border-emerald-500/50 text-emerald-400 bg-emerald-500/10"
                    : ""
                }`}
              >
                {testCase.test_type}
              </Badge>
              <Separator orientation="vertical" className="h-4" />
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                title="Copy test case"
                onClick={(e) => {
                  e.stopPropagation();
                  navigator.clipboard.writeText(formatTestCaseAsText(testCase, index));
                  toast.success("Test case copied");
                }}
              >
                <Copy className="h-3 w-3" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                title="Duplicate test case"
                onClick={(e) => {
                  e.stopPropagation();
                  setFlash("duplicate");
                  setTimeout(() => setFlash(null), 600);
                  onDuplicate();
                }}
              >
                <CopyPlus className="h-3 w-3" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                title={deleteTestCaseConfirm ? "Click again to confirm" : "Delete test case"}
                onClick={(e) => {
                  e.stopPropagation();
                  if (deleteTestCaseConfirm) {
                    setFlash("delete");
                    setTimeout(() => {
                      onDelete();
                      setDeleteTestCaseConfirm(false);
                    }, 300);
                  } else {
                    setDeleteTestCaseConfirm(true);
                    setTimeout(() => setDeleteTestCaseConfirm(false), 3000);
                  }
                }}
              >
                {deleteTestCaseConfirm ? (
                  <Check className="h-3 w-3 text-destructive" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
              </Button>
            </div>
          </div>
        </CardHeader>

        <Collapsible.Content data-collapsible-content className="overflow-hidden">
          <CardContent className="pt-0 space-y-4">
            {/* Description */}
            <div className="rounded-md bg-muted/30 p-3 space-y-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-1">
                  Scenario
                </p>
                <p className="text-sm leading-relaxed">{testCase.description?.scenario}</p>
              </div>
              <Separator />
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-1">
                  Expected Result
                </p>
                <p className="text-sm leading-relaxed">
                  {testCase.description?.expected_result}
                </p>
              </div>
            </div>

            {/* Preconditions */}
            {testCase.preconditions && (
              <div className="rounded-md bg-muted/30 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 mb-1">
                  Preconditions
                </p>
                <p className="text-sm">{testCase.preconditions}</p>
              </div>
            )}

            {/* Steps Table with DnD */}
            {steps.length > 0 && (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onDragCancel={() => setActiveDragIdx(null)}
              >
                <SortableContext
                  items={sortableIds}
                  strategy={verticalListSortingStrategy}
                >
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[40px] text-xs"></TableHead>
                        <TableHead className="w-[40px] text-xs">#</TableHead>
                        <TableHead className="text-xs">Action</TableHead>
                        <TableHead className="w-[80px] text-xs">Data</TableHead>
                        <TableHead className="text-xs">Expected Result</TableHead>
                        <TableHead className="w-[80px] text-xs"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {steps.map((step, stepIdx) => (
                        <SortableStepRow
                          key={sortableIds[stepIdx]}
                          step={step}
                          stepIdx={stepIdx}
                          onEdit={() => setEditingStep({ step, idx: stepIdx })}
                          onDelete={() => handleDeleteClick(stepIdx)}
                        />
                      ))}
                    </TableBody>
                  </Table>
                </SortableContext>
                <DragOverlay dropAnimation={null}>
                  {activeDragIdx !== null && steps[activeDragIdx] && (
                    <div className="flex items-center gap-3 rounded-md border bg-background px-3 py-2 shadow-lg text-sm">
                      <GripVertical className="h-4 w-4 text-muted-foreground/40 shrink-0" />
                      <span className="font-mono text-xs text-muted-foreground font-medium">
                        {steps[activeDragIdx].step}
                      </span>
                      <span className="truncate">{steps[activeDragIdx].action}</span>
                    </div>
                  )}
                </DragOverlay>
              </DndContext>
            )}

            {/* Add Step button */}
            <Button
              variant="outline"
              size="sm"
              className="w-full border-dashed"
              onClick={(e) => {
                e.stopPropagation();
                onAddStep();
              }}
            >
              <Plus className="mr-2 h-3 w-3" />
              Add Step
            </Button>
          </CardContent>
        </Collapsible.Content>
      </Card>
      </Collapsible.Root>

      {/* Edit Dialog */}
      <StepEditDialog
        step={editingStep?.step ?? null}
        open={editingStep !== null}
        onOpenChange={(open) => {
          if (!open) setEditingStep(null);
        }}
        onSave={(updated) => {
          if (editingStep) {
            onUpdateStep(editingStep.idx, updated);
            toast.success(`Step ${updated.step} updated`);
          }
        }}
      />
    </>
  );
}

function JiraSettingsDialog({
  open,
  onOpenChange,
  config,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: JiraConfig;
  onSave: (config: JiraConfig) => void;
}) {
  const [draft, setDraft] = useState<JiraConfig>(config);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; error?: string } | null>(null);
  const [components, setComponents] = useState<JiraComponent[]>([]);
  const [loadingComponents, setLoadingComponents] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(config);
      setTestResult(null);
      setComponents([]);
    }
  }, [open, config]);

  const update = (key: keyof JiraConfig, value: string | string[]) =>
    setDraft((prev) => ({ ...prev, [key]: value }));

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const result = await testJiraConnection(draft);
    setTestResult(result);
    setTesting(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="h-4 w-4" />
            Jira Configuration
          </DialogTitle>
          <DialogDescription>
            Configure connection to BAE Jira instance
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Jira Base URL
            </label>
            <Input
              value={draft.baseUrl}
              onChange={(e) => update("baseUrl", e.target.value)}
              placeholder="https://air-jira.intranet.baesystems.com"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Personal Access Token (PAT)
            </label>
            <Input
              type="password"
              value={draft.pat}
              onChange={(e) => update("pat", e.target.value)}
              placeholder="Enter your Jira PAT"
            />
          </div>
          <Separator />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Project ID
              </label>
              <Input
                value={draft.projectId}
                onChange={(e) => update("projectId", e.target.value)}
                placeholder="13102"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Test Issue Type ID
              </label>
              <Input
                value={draft.testIssueTypeId}
                onChange={(e) => update("testIssueTypeId", e.target.value)}
                placeholder="10100"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Fix Version ID
              </label>
              <Input
                value={draft.fixVersionId}
                onChange={(e) => update("fixVersionId", e.target.value)}
                placeholder="106502"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Component IDs
              </label>
              <div className="flex gap-1.5">
                <Input
                  value={draft.componentIds.join(", ")}
                  onChange={(e) =>
                    update(
                      "componentIds",
                      e.target.value.split(",").map((s) => s.trim()).filter(Boolean)
                    )
                  }
                  placeholder="e.g. 115101"
                  className="flex-1"
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0 text-xs h-9"
                  disabled={loadingComponents || !draft.pat}
                  onClick={async () => {
                    setLoadingComponents(true);
                    try {
                      const result = await fetchProjectComponents("ERPTM", draft);
                      setComponents(result);
                      if (result.length === 0) toast.info("No components found for ERPTM");
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Failed to fetch components");
                    } finally {
                      setLoadingComponents(false);
                    }
                  }}
                >
                  {loadingComponents ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
                  <span className="ml-1">Lookup</span>
                </Button>
              </div>
              {components.length > 0 && (
                <div className="mt-1.5 max-h-32 overflow-y-auto rounded border bg-muted/30 p-1.5 text-xs space-y-0.5">
                  {components.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`w-full text-left px-2 py-1 rounded hover:bg-accent transition-colors ${
                        draft.componentIds.includes(c.id) ? "bg-accent font-medium" : ""
                      }`}
                      onClick={() => {
                        const ids = draft.componentIds.includes(c.id)
                          ? draft.componentIds.filter((id) => id !== c.id)
                          : [...draft.componentIds, c.id];
                        update("componentIds", ids);
                      }}
                    >
                      <span className="font-mono text-muted-foreground">{c.id}</span>{" "}
                      <span>{c.name}</span>
                      {c.description && (
                        <span className="text-muted-foreground/60 ml-1">— {c.description}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              SSL Certificate Path (optional)
            </label>
            <Input
              value={draft.pemPath}
              onChange={(e) => update("pemPath", e.target.value)}
              placeholder="Leave empty to use system certificates"
            />
            <p className="text-[10px] text-muted-foreground/60">
              Only needed if the BAE root CA is not in the system certificate store
            </p>
          </div>

          {/* Test connection result */}
          {testResult && (
            <div
              className={`flex items-center gap-2 rounded-md p-3 text-sm ${
                testResult.ok
                  ? "bg-emerald-500/10 text-emerald-500"
                  : "bg-destructive/10 text-destructive"
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" />
              )}
              {testResult.ok ? "Connection successful" : testResult.error}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={handleTest}
            disabled={testing || !draft.baseUrl || !draft.pat}
          >
            {testing ? (
              <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="mr-2 h-3.5 w-3.5" />
            )}
            Test Connection
          </Button>
          <Button
            onClick={() => {
              onSave(draft);
              onOpenChange(false);
            }}
          >
            <Save className="mr-2 h-3.5 w-3.5" />
            Save Settings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SendToJiraDialog({
  open,
  onOpenChange,
  result,
  config,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  result: TestGenerationResult;
  config: JiraConfig;
}) {
  const testCases = result.test_cases ?? [];
  const [selected, setSelected] = useState<boolean[]>([]);
  const [phase, setPhase] = useState<"select" | "sending" | "done">("select");
  const [progress, setProgress] = useState({ completed: 0, total: 0 });
  const [results, setResults] = useState<SendResult[]>([]);

  useEffect(() => {
    if (open) {
      setSelected(testCases.map(() => true));
      setPhase("select");
      setProgress({ completed: 0, total: 0 });
      setResults([]);
    }
  }, [open, testCases.length]);

  const selectedIndices = selected
    .map((s, i) => (s ? i : -1))
    .filter((i) => i !== -1);
  const selectedCount = selectedIndices.length;

  const blankStepWarnings = selectedIndices
    .filter((i) =>
      (testCases[i]?.steps ?? []).some(
        (s) => !s.action?.trim() || !s.expected_result?.trim()
      )
    )
    .map((i) => testCases[i]?.summary);

  const handleSend = async () => {
    setPhase("sending");
    setProgress({ completed: 0, total: selectedCount });

    const sendResults = await sendAllTestCases(
      result,
      selectedIndices,
      config,
      (completed, total, latest) => {
        setProgress({ completed, total });
        setResults((prev) => [...prev, latest]);
      }
    );

    setResults(sendResults);
    setPhase("done");

    const successCount = sendResults.filter((r) => r.key).length;
    const failCount = sendResults.filter((r) => r.error).length;
    if (failCount === 0) {
      toast.success(`Created ${successCount} test case(s) in Jira`);
    } else {
      toast.error(`${failCount} test case(s) failed to create`);
    }
  };

  const handleCopyKeys = async () => {
    const keys = results.filter((r) => r.key).map((r) => r.key).join("\n");
    try {
      await navigator.clipboard.writeText(keys);
      toast.success("Jira keys copied");
    } catch {
      toast.error("Failed to copy");
    }
  };

  return (
    <Dialog open={open} onOpenChange={phase === "sending" ? undefined : onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="h-4 w-4" />
            {phase === "select" && "Send Test Cases to Jira"}
            {phase === "sending" && "Creating Issues..."}
            {phase === "done" && "Complete"}
          </DialogTitle>
          {phase === "select" && (
            <DialogDescription>
              Select test cases to create as Jira issues in project {config.projectId}
            </DialogDescription>
          )}
        </DialogHeader>

        {/* Selection phase */}
        {phase === "select" && (
          <div className="space-y-4 py-2">
            <ScrollArea className="max-h-[400px]">
              <div className="space-y-2">
                {testCases.map((tc, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 rounded-md border p-3 hover:bg-muted/30 transition-colors"
                  >
                    <Checkbox
                      checked={selected[idx] ?? false}
                      onCheckedChange={(checked) =>
                        setSelected((prev) => {
                          const next = [...prev];
                          next[idx] = checked;
                          return next;
                        })
                      }
                      className="mt-0.5"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">
                        <span className="text-muted-foreground/60 font-mono text-xs mr-2">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        {tc.summary}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 truncate">
                        {tc.steps?.length ?? 0} steps
                      </p>
                    </div>
                    <Badge
                      variant={tc.test_type === "Functional" ? "default" : "outline"}
                      className={`text-xs shrink-0 ${
                        tc.test_type === "Regression"
                          ? "border-emerald-500/50 text-emerald-400 bg-emerald-500/10"
                          : ""
                      }`}
                    >
                      {tc.test_type}
                    </Badge>
                  </div>
                ))}
              </div>
            </ScrollArea>

            {blankStepWarnings.length > 0 && (
              <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/5 px-3 py-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                <div className="text-xs text-amber-600 dark:text-amber-400 space-y-0.5">
                  <p className="font-medium">Some selected test cases have blank steps</p>
                  {blankStepWarnings.map((s, i) => (
                    <p key={i} className="text-amber-500/80 truncate">• {s}</p>
                  ))}
                </div>
              </div>
            )}

            <Separator />

            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                {selectedCount} of {testCases.length} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  className="text-xs text-primary hover:underline"
                  onClick={() => setSelected(testCases.map(() => true))}
                >
                  Select all
                </button>
                <span className="text-muted-foreground/40">|</span>
                <button
                  className="text-xs text-primary hover:underline"
                  onClick={() => setSelected(testCases.map(() => false))}
                >
                  Deselect all
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Sending phase */}
        {phase === "sending" && (
          <div className="space-y-4 py-4">
            <div className="flex items-center gap-3">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <p className="text-sm">
                Creating issue {progress.completed} of {progress.total}...
              </p>
            </div>
            <div className="w-full bg-muted rounded-full h-2">
              <div
                className="bg-primary h-2 rounded-full transition-all"
                style={{
                  width: `${progress.total > 0 ? (progress.completed / progress.total) * 100 : 0}%`,
                }}
              />
            </div>
            <ScrollArea className="max-h-[300px]">
              <div className="space-y-1.5">
                {results.map((r, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    {r.key ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" />
                    )}
                    <span className="truncate">{r.summary}</span>
                    {r.key && (
                      <span className="ml-auto font-mono text-xs text-primary shrink-0">
                        {r.key}
                      </span>
                    )}
                    {r.error && (
                      <span className="ml-auto text-xs text-destructive truncate max-w-[200px]">
                        {r.error}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
        )}

        {/* Done phase */}
        {phase === "done" && (
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-3">
              {results.every((r) => r.key) ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              ) : (
                <AlertCircle className="h-5 w-5 text-amber-500" />
              )}
              <p className="text-sm font-medium">
                {results.filter((r) => r.key).length} of {results.length} issue(s) created
                {results.some((r) => r.error) &&
                  `, ${results.filter((r) => r.error).length} failed`}
              </p>
            </div>

            <ScrollArea className="max-h-[350px]">
              <div className="space-y-2">
                {results.map((r, i) => (
                  <div
                    key={i}
                    className={`flex items-center gap-3 rounded-md border p-3 ${
                      r.error ? "border-destructive/30 bg-destructive/5" : ""
                    }`}
                  >
                    {r.key ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    ) : (
                      <XCircle className="h-4 w-4 text-destructive shrink-0" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm truncate">{r.summary}</p>
                      {r.error && (
                        <p className="text-xs text-destructive mt-0.5">{r.error}</p>
                      )}
                    </div>
                    {r.key && (
                      <a
                        href={`${config.baseUrl}/browse/${r.key}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-1 font-mono text-xs text-primary hover:underline shrink-0"
                      >
                        {r.key}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </ScrollArea>
          </div>
        )}

        <DialogFooter>
          {phase === "select" && (
            <>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button onClick={handleSend} disabled={selectedCount === 0}>
                <Send className="mr-2 h-3.5 w-3.5" />
                Send {selectedCount} Test Case{selectedCount !== 1 ? "s" : ""}
              </Button>
            </>
          )}
          {phase === "done" && (
            <>
              {results.some((r) => r.key) && (
                <Button variant="outline" onClick={handleCopyKeys}>
                  <Copy className="mr-2 h-3.5 w-3.5" />
                  Copy Keys
                </Button>
              )}
              <Button onClick={() => onOpenChange(false)}>Done</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
