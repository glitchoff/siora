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

# `wrangler@latest` is pinned >=4.102.0 deliberately: that is the release that
# added `deploy --temporary`, which is how the Prototype Deployer ships without
# an account. An older global wrangler silently lacks the flag (it is hidden
# from `--help`), and the agent would conclude deployment is impossible.
# `vercel` is kept as the fallback target — its `--temporary` path refuses
# datacenter egress, so it is not the primary.
RUN npm install -g docx pptxgenjs vercel@latest wrangler@latest

COPY --from=docker.io/cloudflare/sandbox:1.0.0 /usr/local/bin/sandbox-shim /usr/local/bin/sandbox-shim

WORKDIR /workspace
CMD ["sleep", "infinity"]