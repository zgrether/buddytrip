# Swap the system font stack for the ruled text face (Archivo at normal width, Zach 11 Dec) in a board's markup.
# Only families that START with system-ui / -apple-system are touched; "'Archivo', system-ui, sans-serif" is left alone.
# font-stretch is inherited, so every swapped family carries font-stretch: 100% (or a condensed parent would leak in).
import re
NEW = "font-family: 'Archivo', system-ui, sans-serif; font-stretch: 100%"
PAT = re.compile(r'font-family:\s*(?:system-ui|-apple-system)[^;"}]*(;\s*font-stretch:\s*100%)?')
def swap(s):
    return PAT.subn(NEW, s)
