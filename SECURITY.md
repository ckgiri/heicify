# Security

heicify sends no data anywhere. The decoder, libheif, is WebAssembly and has no access to files or the network.

Servers that take photos from strangers should limit the file size, set `maxPixels`, and convert in a worker thread that can be stopped.

Please report vulnerabilities through [GitHub's private vulnerability reporting](https://github.com/ckgiri/heicify/security/advisories/new), and not in a public issue.
