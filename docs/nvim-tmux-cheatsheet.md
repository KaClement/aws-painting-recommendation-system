# Neovim + tmux cheatsheet (Python)

Neovim here is LazyVim. The tmux keys come from `~/.config/tmux/tmux.conf`.

## Stage 0: Do the built-in tutorial (30 min)

```bash
nvim +Tutor
```

## Stage 1: Neovim survival kit

Neovim has **modes**. You start in Normal mode, where keys are commands. Press `i` to start typing and `Esc` to go back to commands.

| Keys | What it does |
|---|---|
| `i` / `a` / `o` | insert before cursor / after cursor / on a new line below |
| `Esc` | back to Normal mode (press it whenever you're lost) |
| `h j k l` | left, down, up, right (arrow keys work too) |
| `w` / `b` | jump forward / back one word |
| `gg` / `G` | top / bottom of the file |
| `0` / `$` | start / end of the line |
| `dd` / `yy` / `p` | cut line / copy line / paste |
| `u` / `Ctrl+r` | undo / redo |
| `/word` then `n` | search, then jump to the next match |
| `:w` / `:wq` / `:q!` | save / save and quit / quit without saving |

## Stage 2: Working in a project

Always open Neovim **from the project folder**:

```bash
cd ~/Desktop/Bureau/Github/untitled_project
nvim .
```

`Space` is the **leader** key. If you press it and wait, a popup lists everything you can do next.

| Keys | What it does |
|---|---|
| `Space e` | file tree on the left. In the tree: `Enter` opens, `a` creates a file (end the name with `/` for a folder), `d` deletes, `r` renames, `?` shows help |
| `Space Space` | **find a file by name** (fuzzy search) |
| `Space /` | search text across the whole project |
| `Space ,` | list of open files |
| `Shift+h` / `Shift+l` | previous / next open file (the tabs at the top) |
| `Space bd` | close the current file |
| `Space \|` / `Space -` | split the screen right / below |
| `Ctrl+h/j/k/l` | move between splits |

## Stage 3: tmux

Your **prefix is `Ctrl+Space`** (`Ctrl+b` also works): press it, release, then press the next key.

| Keys | What it does |
|---|---|
| `tmux new -s myproj` | start a session named myproj (run in a normal terminal) |
| `tmux a` | reattach to your last session |
| prefix `d` | detach (everything keeps running) |
| `Alt+Shift+Enter` (or prefix `v`) | split a pane **to the right** |
| `Alt+Enter` (or prefix `h`) | split a pane **below** |
| `Ctrl+Alt+arrows` | move between panes (the mouse works too) |
| `Ctrl+Alt+Shift+arrows` | resize the current pane |
| `Alt+Escape` or prefix `x` | close the current pane |
| prefix `c` | new window (like a tab) |
| `Alt+1`…`Alt+9` / `Alt+Left/Right` | switch between windows |
| prefix `r` | rename the current window |
| prefix `[` | scroll mode (`v` selects, `y` copies, `q` exits) |

## Daily Python workflow

```bash
cd ~/Desktop/Bureau/Github/untitled_project
tmux new -s proj          # or `tmux a` if the session already exists
nvim .                    # left pane: edit
# Alt+Shift+Enter          → right pane: source .venv/bin/activate, then python ... / pytest
```

Edit on the left, save with `:w`, press `Ctrl+Alt+Right` to jump to the terminal, press `↑ Enter` to rerun the last command, then `Ctrl+Alt+Left` to go back.

## Python code navigation

These need the Python extra: in nvim run `:LazyExtras`, put the cursor on `lang.python`, press `x`, then restart.

| Keys | What it does |
|---|---|
| `gd` | go to definition |
| `K` | show docs for the thing under the cursor |
| `Space cr` | rename a variable everywhere |
| `Space ca` | code fixes |
| `Space cf` | format the file |
