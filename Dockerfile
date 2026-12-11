FROM python:3.11-slim

# Hugging Face Spaces run containers as user 1000
RUN useradd -m -u 1000 user
WORKDIR /home/user/app

COPY --chown=user requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY --chown=user . .
RUN mkdir -p /home/user/app/data && chown -R user:user /home/user/app

USER user
ENV PYTHONUNBUFFERED=1
EXPOSE 7860
CMD ["python", "app.py"]
