# Blender MCP

## Blender MCP

[Docs](https://www.blender.org/lab/mcp-server)

### Install in Blender

Edit -> Preferences -> Addons -> Install from disk

Enable Online Access under System

Then start the MCP

### Clone

git clone https://projects.blender.org/lab/blender_mcp.git ~/bin/blender/blender_mcp

### Add in Vs Code

Go command palette -> MCP -> Add Server

Select command (stdio)

uv --directory ~/bin/blender/blender_mcp/mcp run blender-mcp

Then select Add globally and you end up saving it into `~/.copilot/mcp-config.json`
