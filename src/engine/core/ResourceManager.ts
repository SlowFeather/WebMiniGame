export interface Resource {
    id: string;
    type: string;
    data: any;
  }

  export class ResourceManager {
    private static _instance: ResourceManager;
    private resources = new Map<string, Resource>();
    private loadingPromises = new Map<string, Promise<Resource>>();
    private listeners = new Map<string, Set<() => void>>();

    onChange(id: string, listener: () => void): () => void {
      const listeners = this.listeners.get(id) ?? new Set<() => void>();
      this.listeners.set(id, listeners);
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
        if (!listeners.size) this.listeners.delete(id);
      };
    }
  
    private constructor() {}
  
    static get instance(): ResourceManager {
      if (!this._instance) {
        this._instance = new ResourceManager();
      }
      return this._instance;
    }
  
    // 加载图片资源
    async loadImage(id: string, url: string): Promise<HTMLImageElement> {
      if (this.resources.has(id)) {
        return this.resources.get(id)!.data as HTMLImageElement;
      }
  
      if (this.loadingPromises.has(id)) {
        const resource = await this.loadingPromises.get(id)!;
        return resource.data as HTMLImageElement;
      }
  
      const promise = new Promise<Resource>((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const resource: Resource = { id, type: 'image', data: img };
          if (this.loadingPromises.get(id) === promise) {
            this.resources.set(id, resource);
            this.listeners.get(id)?.forEach(listener => listener());
          }
          resolve(resource);
        };
        img.onerror = reject;
        img.src = url;
      });
  
      this.loadingPromises.set(id, promise);
      try {
        return (await promise).data as HTMLImageElement;
      } finally {
        if (this.loadingPromises.get(id) === promise) this.loadingPromises.delete(id);
      }
    }
  
    // 加载音频资源
    async loadAudio(id: string, url: string): Promise<HTMLAudioElement> {
      if (this.resources.has(id)) {
        return this.resources.get(id)!.data as HTMLAudioElement;
      }
  
      const audio = new Audio(url);
      await audio.load();
      
      const resource: Resource = { id, type: 'audio', data: audio };
      this.resources.set(id, resource);
      
      return audio;
    }
  
    // 加载JSON资源
    async loadJSON(id: string, url: string): Promise<any> {
      if (this.resources.has(id)) {
        return this.resources.get(id)!.data;
      }
  
      const response = await fetch(url);
      const data = await response.json();
      
      const resource: Resource = { id, type: 'json', data };
      this.resources.set(id, resource);
      
      return data;
    }
  
    // 获取资源
    get<T = any>(id: string): T | null {
      const resource = this.resources.get(id);
      return resource ? resource.data as T : null;
    }
  
    // 删除资源
    remove(id: string): void {
      this.loadingPromises.delete(id);
      if (this.resources.delete(id)) this.listeners.get(id)?.forEach(listener => listener());
    }
  
    // 清理所有资源
    clear(): void {
      for (const id of this.resources.keys()) this.remove(id);
      this.loadingPromises.clear();
    }
  }
