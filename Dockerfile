FROM node:24-trixie-slim

RUN apt-get update \
	&& apt-get install -y --no-install-recommends \
		ca-certificates git python3 python3-pip fuse3 s3fs ffmpeg \
	&& rm -rf /var/lib/apt/lists/*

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

RUN npm install -g docx pptxgenjs

COPY --from=docker.io/cloudflare/sandbox:1.0.0 /usr/local/bin/sandbox-shim /usr/local/bin/sandbox-shim

WORKDIR /workspace
CMD ["sleep", "infinity"]