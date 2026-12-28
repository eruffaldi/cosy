IMAGE = controtempo
.PHONY: all dev test build clean
all: build

test:
	docker build --target test -t $(IMAGE):test .

dev:
	docker build --target dev -t $(IMAGE):dev .
	docker run --rm -it -v "$(CURDIR)/src:/app/src" -p 3000:3000 $(IMAGE):dev

build:
	DOCKER_BUILDKIT=1 docker build --target export --output type=local,dest=dist .

clean:
	rm -rf dist node_modules
	-docker rmi -f $(IMAGE):test $(IMAGE):dev
