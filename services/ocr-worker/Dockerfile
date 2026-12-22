FROM python:3.11-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 OCR_MODELS_DIR=/models OMP_THREAD_LIMIT=1 NO_ALBUMENTATIONS_UPDATE=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng tesseract-ocr-hin tesseract-ocr-amh libgl1 libglib2.0-0 libgomp1 \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv
COPY requirements.txt .
RUN pip install -r requirements.txt --extra-index-url https://download.pytorch.org/whl/cpu
COPY app ./app
# Models are baked in here, so the running service never needs the internet.
RUN python -m app.fetch_models /models && chmod -R a+rX /models
RUN useradd --system --create-home ocr
USER ocr
# Paddle creates cache folders under HOME; keep it writable with a read-only root.
ENV HOME=/tmp
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8090/health', timeout=4)"
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8090", "--no-access-log"]
