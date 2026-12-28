FROM python:3.12-slim
COPY renderer.lock /app/
RUN pip install --no-cache-dir --only-binary :all: --require-hashes -r /app/renderer.lock
# Resolve the bundled template's only external package at build time.
ADD --checksum=sha256:31374c788d6850c7fd3da742a67e8a753e5644fa0c677b845f75be8aa488380c https://packages.typst.org/preview/fontawesome-0.6.0.tar.gz /app/icons.tgz
RUN mkdir /app/icons && tar xzf /app/icons.tgz -C /app/icons && chmod -R a+rX /app/icons
COPY job.py /app/
ENV HOME=/tmp XDG_CACHE_HOME=/tmp/cache PYTHONDONTWRITEBYTECODE=1
WORKDIR /tmp
USER 65532:65532
ENTRYPOINT ["python", "/app/job.py"]
