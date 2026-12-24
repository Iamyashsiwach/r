# The model server for AWS Lambda: llama.cpp, three small models, and index.mjs in front of them.
# It runs only while someone is asking, so an idle month costs nothing but storage.
FROM ollama/ollama@sha256:d77166071334b4e4f1047054cbf9492e444b2d34dcd4b4dea571ef3aeeed896d AS engine

FROM public.ecr.aws/lambda/nodejs:24
COPY --from=engine /usr/lib/ollama/llama-server /usr/lib/ollama/lib*.so* /engine/
# Lambda runs this without root, so the folder has to be open to everyone.
RUN mkdir -m 755 /models
# The same files `npm run local` uses, except that the 2B is the 4-bit one: half the size, quicker on a processor.
ADD --chmod=444 --checksum=sha256:889ea3b9143cdc32146c7d530ce5f3d452ec18069086f6f4167ce9ae72a9691f https://registry.ollama.ai/v2/library/qwen3.5/blobs/sha256:889ea3b9143cdc32146c7d530ce5f3d452ec18069086f6f4167ce9ae72a9691f /models/qwen-0.8b.gguf
ADD --chmod=444 --checksum=sha256:5ba2eb9bf28c5b5ff7a705f07bd9269f0f2dbd6cb2b4c46d5f98ed8d15d18883 https://registry.ollama.ai/v2/library/qwen3.5/blobs/sha256:5ba2eb9bf28c5b5ff7a705f07bd9269f0f2dbd6cb2b4c46d5f98ed8d15d18883 /models/qwen-0.8b-eyes.gguf
ADD --chmod=444 --checksum=sha256:20cb277f0967ace47b0b5d5658e5e494a88937f7378b74b5a266496400938f4c https://registry.ollama.ai/v2/library/qwen3.5/blobs/sha256:20cb277f0967ace47b0b5d5658e5e494a88937f7378b74b5a266496400938f4c /models/qwen-2b.gguf
ADD --chmod=444 --checksum=sha256:5ddf560e34046fd958b2576324f2a9b57d70f297afe6526958d60a23f3bfc20b https://registry.ollama.ai/v2/library/qwen3.5/blobs/sha256:5ddf560e34046fd958b2576324f2a9b57d70f297afe6526958d60a23f3bfc20b /models/qwen-2b-eyes.gguf
ADD --chmod=444 --checksum=sha256:970aa74c0a90ef7482477cf803618e776e173c007bf957f635f1015bfcfef0e6 https://registry.ollama.ai/v2/library/nomic-embed-text/blobs/sha256:970aa74c0a90ef7482477cf803618e776e173c007bf957f635f1015bfcfef0e6 /models/nomic.gguf
COPY --chmod=444 index.mjs ./
CMD ["index.handler"]
