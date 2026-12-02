export function setLayoutDragging(dragging: boolean) {
  document.documentElement.toggleAttribute('data-git-dragging', dragging)
}
