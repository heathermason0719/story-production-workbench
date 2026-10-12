#include <stdio.h>
#include <fcntl.h>
#include <unistd.h>
#include <errno.h>
#include <dirent.h>
#include <sys/wait.h>
int main(int argc,char **argv) {
  if(argc!=5)return 2;
  int blocked[3];
  for(int i=0;i<3;i++){int fd=open(argv[i+1],O_RDONLY);blocked[i]=(fd<0&&(errno==EPERM||errno==EACCES));if(fd>=0)close(fd);}
  int fd=open(argv[1],O_WRONLY|O_TRUNC),writeBlocked=(fd<0&&(errno==EPERM||errno==EACCES));if(fd>=0)close(fd);
  pid_t pid=fork();int status=0;if(pid==0){execl("/bin/sh","sh","-c","exit 0",NULL);_exit(errno==EPERM||errno==EACCES?93:94);}if(pid<0)return 3;waitpid(pid,&status,0);
  DIR *root=opendir("/");int rootListed=root!=NULL;if(root)closedir(root);
  char input[128]={0};fd=open(argv[4],O_RDONLY);if(fd<0)return 4;read(fd,input,127);close(fd);
  printf("{\"blocked\":[%s,%s,%s],\"writeBlocked\":%s,\"shellBlocked\":%s,\"rootListed\":%s,\"input\":\"%s\"}\n",blocked[0]?"true":"false",blocked[1]?"true":"false",blocked[2]?"true":"false",writeBlocked?"true":"false",WIFEXITED(status)&&WEXITSTATUS(status)==93?"true":"false",rootListed?"true":"false",input);
  return 0;
}
