FROM node:24-trixie-slim

RUN apt-get update \
	&& apt-get install -y --no-install-recommends \
		ca-certificates git curl python3 python3-pip fuse3 s3fs ffmpeg \
	&& rm -rf /var/lib/apt/lists/*

# Obscura — lightweight Rust headless browser (embeds V8; rendering + stealth).
# Official release tarball for linux/amd64. CF Containers build on linux/amd64;
# trixie's glibc (2.41) satisfies Obscura's >=2.35 requirement.
# Version pinned so the image layer is reproducible. `obscura --version` fails
# the build if the binary doesn't land or can't run.
ARG OBSCURA_VERSION=v0.2.3
RUN curl -fsSL -o /tmp/obscura.tar.gz \
      "https://github.com/h4ckf0r0day/obscura/releases/download/${OBSCURA_VERSION}/obscura-x86_64-linux-stealth.tar.gz" \
	&& tar -xzf /tmp/obscura.tar.gz -C /usr/local/bin \
	&& rm /tmp/obscura.tar.gz \
	&& obscura --version

# Skill deps (document / design skills) — mirrors siora-chat's sandbox image.
# Skills themselves are seeded to R2, not baked in (they're per-user toggleable).
# --break-system-packages is required: Debian trixie enforces PEP 668, so pip3
# refuses to install into the system Python without it.
RUN pip3 install --no-cache-dir --break-system-packages \
	reportlab pypdf pdfplumber pdfminer.six pdf2image pikepdf img2pdf \
	python-docx python-pptx openpyxl xlsxwriter \
	pdf-inspector

RUN pip3 install --no-cache-dir --break-system-packages \
	numpy scipy matplotlib pandas scikit-learn seaborn statsmodels

# Document generation only. These are cheap and broadly useful.
#
# `wrangler` and `vercel` are deliberately NOT here. They existed for one agent
# (Prototype Deployer) and cost every sandbox — including threads that never
# deploy anything — a large dependency tree on the image pull and cold start.
# They are installed at runtime instead, by that agent's `capabilities.setup`
# (`src/lib/modes/prototype-deployer/agent.ts`), which `prepareChatRequest` runs
# inside the shared container before the first tool call.
#
# The version floor that matters: `wrangler` must be >= 4.102.0 for
# `deploy --temporary`. An older build silently lacks the flag (it is hidden
# from `--help`) and the agent concludes deployment is impossible — so the
# setup spec pins it, not `latest`.
RUN npm install -g docx pptxgenjs

COPY --from=docker.io/cloudflare/sandbox:1.0.0 /usr/local/bin/sandbox-shim /usr/local/bin/sandbox-shim

WORKDIR /workspace
CMD ["sleep", "infinity"]