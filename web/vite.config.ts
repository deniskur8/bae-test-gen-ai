import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import fs from "node:fs";

interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  path: string;
}

function readLlmConfig(env: Record<string, string>): LlmConfig {
  return {
    baseUrl: env.LLM_BASE_URL || "https://chat.ai.electra.lan",
    apiKey: env.LLM_API_KEY || "",
    model: env.LLM_MODEL || "openai/gpt-oss-120b",
    path: env.LLM_PATH || "/api/chat/completions",
  };
}

// All outbound calls use node:https.request directly so we connect straight
// to the target host. Node's https module does not consult HTTPS_PROXY env
// vars, which is what we want for BAE-internal services like *.electra.lan
// and *.baesystems.com — those must bypass the corporate web proxy.
const apiPlugin = (llm: LlmConfig) => ({
  name: "local-api",
  configureServer(server: import("vite").ViteDevServer) {
    server.middlewares.use((req, res, next) => {
      if (req.url === "/api/llm-info") {
        if (!llm.apiKey) {
          res.statusCode = 503;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: "LLM_API_KEY not set" }));
          return;
        }
        const url = new URL(`${llm.baseUrl}/api/models`);
        import("node:https").then(({ default: https }) => {
          const upstream = https.request(
            {
              hostname: url.hostname,
              port: url.port || 443,
              path: url.pathname,
              method: "GET",
              headers: {
                Accept: "application/json",
                Authorization: `Bearer ${llm.apiKey}`,
              },
            },
            (upRes) => {
              let body = "";
              upRes.on("data", (chunk: Buffer) => (body += chunk));
              upRes.on("end", () => {
                res.setHeader("Content-Type", "application/json");
                if (upRes.statusCode !== 200) {
                  res.statusCode = upRes.statusCode ?? 502;
                  res.end(body);
                  return;
                }
                try {
                  const data = JSON.parse(body);
                  const models: { id: string; max_model_len?: number }[] = data.data ?? [];
                  const match = models.find((m) => m.id === llm.model) ?? models[0];
                  res.end(JSON.stringify({
                    model: match?.id ?? llm.model,
                    max_model_len: match?.max_model_len,
                    available: models.map((m) => m.id),
                  }));
                } catch {
                  res.statusCode = 500;
                  res.end(JSON.stringify({ error: "Failed to parse LLM response" }));
                }
              });
            }
          );
          upstream.on("error", (err) => {
            res.statusCode = 502;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: `LLM not reachable: ${err.message}` }));
          });
          upstream.end();
        });
        return;
      } else if (req.url === "/api/chat-completions" && req.method === "POST") {
        if (!llm.apiKey) {
          res.statusCode = 503;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: "LLM_API_KEY not set — see .env.example" }));
          return;
        }

        let raw = "";
        req.on("data", (chunk: Buffer) => (raw += chunk));
        req.on("end", () => {
          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(raw);
          } catch {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: "Invalid JSON body" }));
            return;
          }

          const payload = JSON.stringify({ model: llm.model, ...parsed });
          const url = new URL(`${llm.baseUrl}${llm.path}`);

          import("node:https").then(({ default: https }) => {
            const upstream = https.request(
              {
                hostname: url.hostname,
                port: url.port || 443,
                path: url.pathname,
                method: "POST",
                headers: {
                  Accept: "text/event-stream",
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${llm.apiKey}`,
                  "Content-Length": Buffer.byteLength(payload),
                },
              },
              (upRes) => {
                res.statusCode = upRes.statusCode ?? 502;
                const ct = upRes.headers["content-type"];
                if (ct) res.setHeader("Content-Type", ct);
                upRes.on("data", (chunk: Buffer) => res.write(chunk));
                upRes.on("end", () => res.end());
              }
            );

            upstream.on("error", (err) => {
              res.statusCode = 502;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify({ error: `LLM connection failed: ${err.message}` }));
            });

            req.on("close", () => upstream.destroy());
            upstream.write(payload);
            upstream.end();
          });
        });
        return;
      } else if (req.url === "/api/prompts") {
        const dir = path.resolve(__dirname, "..");
        const files = fs
          .readdirSync(dir)
          .filter((f: string) => f.startsWith("prompt") && f.endsWith(".txt"))
          .sort();
        const prompts = files.map((f: string) => ({
          name: f.replace(".txt", ""),
          content: fs.readFileSync(path.join(dir, f), "utf-8"),
        }));
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(prompts));
      } else if (req.url === "/api/ecrs") {
        const dir = path.resolve(__dirname, "../ecrs");
        if (!fs.existsSync(dir)) {
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify([]));
          return;
        }
        const files = fs
          .readdirSync(dir)
          .filter((f: string) => f.endsWith(".txt"));
        const ecrs = files.map((f: string) => ({
          name: f.replace(".txt", ""),
          content: fs.readFileSync(path.join(dir, f), "utf-8"),
        }));
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(ecrs));
      } else if (req.url === "/api/jira/test-connection" && req.method === "POST") {
        let body = "";
        req.on("data", (chunk: Buffer) => (body += chunk));
        req.on("end", () => {
          try {
            const { baseUrl, pat, pemPath } = JSON.parse(body);
            const url = new URL(`${baseUrl}/rest/api/2/myself`);

            import("node:https").then(({ default: https }) => {
              const pemFullPath = path.isAbsolute(pemPath || "") ? pemPath : path.resolve(__dirname, "..", pemPath || "BAE-Systems-Root-CA-UK-2015.pem");
              const options: import("node:https").RequestOptions = {
                hostname: url.hostname,
                port: url.port || 443,
                path: url.pathname,
                method: "GET",
                headers: {
                  Accept: "application/json",
                  Authorization: `Bearer ${pat}`,
                },
                ...(fs.existsSync(pemFullPath) ? { ca: fs.readFileSync(pemFullPath) } : {}),
              };

              const jiraReq = https.request(options, (jiraRes) => {
                let data = "";
                jiraRes.on("data", (chunk: Buffer) => (data += chunk));
                jiraRes.on("end", () => {
                  res.setHeader("Content-Type", "application/json");
                  if (jiraRes.statusCode && jiraRes.statusCode >= 200 && jiraRes.statusCode < 300) {
                    res.end(JSON.stringify({ ok: true, user: JSON.parse(data) }));
                  } else {
                    res.statusCode = jiraRes.statusCode ?? 500;
                    res.end(JSON.stringify({ error: `Jira returned ${jiraRes.statusCode}: ${data.slice(0, 500)}` }));
                  }
                });
              });

              jiraReq.on("error", (err) => {
                res.statusCode = 502;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ error: `Connection failed: ${err.message}` }));
              });

              jiraReq.end();
            });
          } catch (err) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: `Invalid request: ${err}` }));
          }
        });
      } else if (req.url === "/api/jira/create-issue" && req.method === "POST") {
        let body = "";
        req.on("data", (chunk: Buffer) => (body += chunk));
        req.on("end", () => {
          try {
            const { baseUrl, pat, pemPath, issue } = JSON.parse(body);
            const url = new URL(`${baseUrl}/rest/api/2/issue`);
            const payload = JSON.stringify(issue);

            import("node:https").then(({ default: https }) => {
              const pemFullPath = path.isAbsolute(pemPath || "") ? pemPath : path.resolve(__dirname, "..", pemPath || "BAE-Systems-Root-CA-UK-2015.pem");
              const options: import("node:https").RequestOptions = {
                hostname: url.hostname,
                port: url.port || 443,
                path: url.pathname,
                method: "POST",
                headers: {
                  Accept: "application/json",
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${pat}`,
                  "Content-Length": Buffer.byteLength(payload),
                },
                ...(fs.existsSync(pemFullPath) ? { ca: fs.readFileSync(pemFullPath) } : {}),
              };

              const jiraReq = https.request(options, (jiraRes) => {
                let data = "";
                jiraRes.on("data", (chunk: Buffer) => (data += chunk));
                jiraRes.on("end", () => {
                  res.setHeader("Content-Type", "application/json");
                  if (jiraRes.statusCode && jiraRes.statusCode >= 200 && jiraRes.statusCode < 300) {
                    res.end(data);
                  } else {
                    res.statusCode = jiraRes.statusCode ?? 500;
                    res.end(JSON.stringify({ error: `Jira returned ${jiraRes.statusCode}: ${data.slice(0, 500)}` }));
                  }
                });
              });

              jiraReq.on("error", (err) => {
                res.statusCode = 502;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ error: `Connection failed: ${err.message}` }));
              });

              jiraReq.write(payload);
              jiraReq.end();
            });
          } catch (err) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: `Invalid request: ${err}` }));
          }
        });
      } else if (req.url?.startsWith("/api/jira/issue/") && req.method === "GET") {
        const issueKey = req.url.replace("/api/jira/issue/", "");
        const pat = req.headers["x-jira-pat"] as string;
        const baseUrl = (req.headers["x-jira-url"] as string) || "https://air-jira.intranet.baesystems.com";
        const pemPath = (req.headers["x-jira-pem"] as string) || "BAE-Systems-Root-CA-UK-2015.pem";

        if (!pat) {
          res.statusCode = 401;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ error: "No PAT provided" }));
          return;
        }

        const url = new URL(`${baseUrl}/rest/api/2/issue/${encodeURIComponent(issueKey)}?fields=summary,description,labels,components`);

        import("node:https").then(({ default: https }) => {
          const pemFullPath = path.resolve(__dirname, "..", pemPath);
          const options: import("node:https").RequestOptions = {
            hostname: url.hostname,
            port: url.port || 443,
            path: url.pathname + url.search,
            method: "GET",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${pat}`,
            },
            ...(fs.existsSync(pemFullPath) ? { ca: fs.readFileSync(pemFullPath) } : {}),
          };

          const jiraReq = https.request(options, (jiraRes) => {
            let data = "";
            jiraRes.on("data", (chunk: Buffer) => (data += chunk));
            jiraRes.on("end", () => {
              res.setHeader("Content-Type", "application/json");
              if (jiraRes.statusCode && jiraRes.statusCode >= 200 && jiraRes.statusCode < 300) {
                res.end(data);
              } else {
                res.statusCode = jiraRes.statusCode ?? 500;
                res.end(JSON.stringify({ error: `Jira returned ${jiraRes.statusCode}: ${data.slice(0, 500)}` }));
              }
            });
          });

          jiraReq.on("error", (err) => {
            res.statusCode = 502;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: `Connection failed: ${err.message}` }));
          });

          jiraReq.end();
        });
      } else if (req.url?.startsWith("/api/jira/project-components") && req.method === "POST") {
        let body = "";
        req.on("data", (chunk: Buffer) => (body += chunk));
        req.on("end", () => {
          try {
            const { baseUrl, pat, pemPath, projectKey } = JSON.parse(body);
            const url = new URL(`${baseUrl}/rest/api/2/project/${encodeURIComponent(projectKey)}/components`);

            import("node:https").then(({ default: https }) => {
              const pemFullPath = path.isAbsolute(pemPath || "") ? pemPath : path.resolve(__dirname, "..", pemPath || "BAE-Systems-Root-CA-UK-2015.pem");
              const options: import("node:https").RequestOptions = {
                hostname: url.hostname,
                port: url.port || 443,
                path: url.pathname,
                method: "GET",
                headers: {
                  Accept: "application/json",
                  Authorization: `Bearer ${pat}`,
                },
                ...(fs.existsSync(pemFullPath) ? { ca: fs.readFileSync(pemFullPath) } : {}),
              };

              const jiraReq = https.request(options, (jiraRes) => {
                let data = "";
                jiraRes.on("data", (chunk: Buffer) => (data += chunk));
                jiraRes.on("end", () => {
                  res.setHeader("Content-Type", "application/json");
                  if (jiraRes.statusCode && jiraRes.statusCode >= 200 && jiraRes.statusCode < 300) {
                    res.end(data);
                  } else {
                    res.statusCode = jiraRes.statusCode ?? 500;
                    res.end(JSON.stringify({ error: `Jira returned ${jiraRes.statusCode}: ${data.slice(0, 500)}` }));
                  }
                });
              });

              jiraReq.on("error", (err) => {
                res.statusCode = 502;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ error: `Connection failed: ${err.message}` }));
              });

              jiraReq.end();
            });
          } catch (err) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: `Invalid request: ${err}` }));
          }
        });
      } else if (req.url?.startsWith("/api/jira/search") && req.method === "POST") {
        let body = "";
        req.on("data", (chunk: Buffer) => (body += chunk));
        req.on("end", () => {
          try {
            const { baseUrl, pat, pemPath, jql, maxResults } = JSON.parse(body);
            const url = new URL(`${baseUrl}/rest/api/2/search`);
            const payload = JSON.stringify({
              jql,
              maxResults: maxResults ?? 10,
              fields: ["summary", "description", "labels", "components"],
            });

            import("node:https").then(({ default: https }) => {
              const pemFullPath = path.isAbsolute(pemPath || "") ? pemPath : path.resolve(__dirname, "..", pemPath || "BAE-Systems-Root-CA-UK-2015.pem");
              const options: import("node:https").RequestOptions = {
                hostname: url.hostname,
                port: url.port || 443,
                path: url.pathname,
                method: "POST",
                headers: {
                  Accept: "application/json",
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${pat}`,
                  "Content-Length": Buffer.byteLength(payload),
                },
                ...(fs.existsSync(pemFullPath) ? { ca: fs.readFileSync(pemFullPath) } : {}),
              };

              const jiraReq = https.request(options, (jiraRes) => {
                let data = "";
                jiraRes.on("data", (chunk: Buffer) => (data += chunk));
                jiraRes.on("end", () => {
                  res.setHeader("Content-Type", "application/json");
                  if (jiraRes.statusCode && jiraRes.statusCode >= 200 && jiraRes.statusCode < 300) {
                    res.end(data);
                  } else {
                    res.statusCode = jiraRes.statusCode ?? 500;
                    res.end(JSON.stringify({ error: `Jira returned ${jiraRes.statusCode}: ${data.slice(0, 500)}` }));
                  }
                });
              });

              jiraReq.on("error", (err) => {
                res.statusCode = 502;
                res.setHeader("Content-Type", "application/json");
                res.end(JSON.stringify({ error: `Connection failed: ${err.message}` }));
              });

              jiraReq.write(payload);
              jiraReq.end();
            });
          } catch (err) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: `Invalid request: ${err}` }));
          }
        });
      } else {
        next();
      }
    });
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, path.resolve(__dirname, ".."), "");
  const llm = readLlmConfig(env);
  return {
    plugins: [react(), tailwindcss(), apiPlugin(llm)],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    server: { port: 3000 },
  };
});
