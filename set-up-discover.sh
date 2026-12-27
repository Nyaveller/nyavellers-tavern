#!/bin/sh
cd "$(dirname "$0")" && exec node tools/helper.mjs "${1:-install}" ${2:+"$2"}
